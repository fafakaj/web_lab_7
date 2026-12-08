package ru.itmo.students.config;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.context.Initialized;
import jakarta.enterprise.event.Observes;
import jakarta.inject.Inject;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import ru.itmo.students.dto.RegisterRequest;
import ru.itmo.students.dto.StudentRequest;
import ru.itmo.students.security.JwtService;
import ru.itmo.students.service.AuthService;
import ru.itmo.students.service.StudentService;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Set;
import java.util.logging.Logger;

@ApplicationScoped
public class StartupData {
    private static final Logger LOG = Logger.getLogger(StartupData.class.getName());
    private static final String DEMO_STUDENTS = "/META-INF/demo-students.json";

    @Inject
    AuthService authService;

    @Inject
    StudentService studentService;

    @Inject
    JwtService jwtService;

    @Inject
    Validator validator;

    @Inject
    @ConfigProperty(name = "ADMIN_USERNAME")
    String adminUsername;

    @Inject
    @ConfigProperty(name = "ADMIN_EMAIL")
    String adminEmail;

    @Inject
    @ConfigProperty(name = "ADMIN_PASSWORD")
    String adminPassword;

    void onStart(@Observes @Initialized(ApplicationScoped.class) Object event) {
        jwtService.getAccessTtl();

        try {
            createAdmin();
            createDemoStudents();
        } catch (RuntimeException e) {
            LOG.severe("Приложение не смогло подготовить данные при старте. Проверьте, что база данных запущена "
                    + "и что настройки DB_* и ADMIN_* в файле .env верные. Причина: " + e);
            throw e;
        }
    }

    private void createAdmin() {
        RegisterRequest admin = new RegisterRequest(adminUsername, adminEmail, adminPassword);

        Set<ConstraintViolation<RegisterRequest>> violations = validator.validate(admin);
        if (!violations.isEmpty()) {
            ConstraintViolation<RegisterRequest> first = violations.iterator().next();
            throw new IllegalStateException("ADMIN_* в .env: " + first.getPropertyPath() + " — " + first.getMessage());
        }
        authService.createAdminIfMissing(admin);
    }

    private void createDemoStudents() {
        List<StudentRequest> students;
        try (InputStream json = StartupData.class.getResourceAsStream(DEMO_STUDENTS)) {
            students = List.of(JsonConfig.JSONB.fromJson(json, StudentRequest[].class));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }

        for (StudentRequest student : students) {
            Set<ConstraintViolation<StudentRequest>> violations = validator.validate(student);
            if (!violations.isEmpty()) {
                ConstraintViolation<StudentRequest> first = violations.iterator().next();
                throw new IllegalStateException(DEMO_STUDENTS + ", ИСУ " + student.isuId() + ": "
                        + first.getPropertyPath() + " — " + first.getMessage());
            }
        }
        studentService.createDemoIfEmpty(students);
    }
}
