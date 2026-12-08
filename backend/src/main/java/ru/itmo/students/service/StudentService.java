package ru.itmo.students.service;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import ru.itmo.students.config.JsonConfig;
import ru.itmo.students.dto.PageResponse;
import ru.itmo.students.dto.StudentFilter;
import ru.itmo.students.dto.StudentMapper;
import ru.itmo.students.dto.StudentRequest;
import ru.itmo.students.dto.StudentResponse;
import ru.itmo.students.entity.Student;
import ru.itmo.students.entity.StudentEvent;
import ru.itmo.students.exception.ConflictException;
import ru.itmo.students.exception.DataValidationException;
import ru.itmo.students.exception.ResourceNotFoundException;
import ru.itmo.students.repository.StudentEventRepository;
import ru.itmo.students.repository.StudentRepository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import java.util.logging.Logger;

@ApplicationScoped
public class StudentService {
    private static final Logger LOG = Logger.getLogger(StudentService.class.getName());

    private static final LocalDate EARLIEST_CHECK_IN = LocalDate.of(2000, 1, 1);
    private static final int MAX_STAY_YEARS = 9;
    private static final DateTimeFormatter RU_DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    @Inject
    StudentRepository repository;

    @Inject
    StudentEventRepository events;

    @Inject
    Event<StudentEvent> recorded;

    public PageResponse<StudentResponse> find(StudentFilter filter) {
        List<StudentResponse> items = repository.find(filter).stream()
                .map(StudentMapper::toResponse)
                .toList();
        return new PageResponse<>(items, filter.page(), filter.size(), repository.count(filter));
    }

    public StudentResponse get(String isuId) {
        return StudentMapper.toResponse(findOrThrow(isuId));
    }

    @Transactional
    public StudentResponse create(StudentRequest request, Change change) {
        if (request.isuId() == null) {
            throw new DataValidationException("isu_id", "Обязательное поле");
        }
        checkDates(request.checkIn(), request.checkOut());

        if (repository.existsById(request.isuId())) {
            throw new ConflictException("isu_id", "Студент с ИСУ " + request.isuId() + " уже есть");
        }

        Student student = new Student();
        student.setIsuId(request.isuId());
        StudentMapper.copyToEntity(request, student);
        repository.save(student);

        StudentResponse created = StudentMapper.toResponse(student);
        record(change, "CREATED", null, created);
        LOG.info("Создан студент " + student.getIsuId());
        return created;
    }

    @Transactional
    public void createDemoIfEmpty(List<StudentRequest> students) {
        if (!repository.isEmpty()) {
            return;
        }
        students.forEach(student -> create(student, Change.STARTUP));
        LOG.info("Добавлены демо-студенты: " + students.size());
    }

    @Transactional
    public StudentResponse replace(String isuId, StudentRequest request, Change change) {
        if (request.isuId() != null && !request.isuId().equals(isuId)) {
            throw new DataValidationException("isu_id", "ИСУ менять нельзя");
        }

        Student student = findOrThrow(isuId);
        checkDates(request.checkIn(), request.checkOut());
        StudentResponse before = StudentMapper.toResponse(student);
        StudentMapper.copyToEntity(request, student);
        StudentResponse after = StudentMapper.toResponse(student);

        // PUT с теми же данными ничего не меняет — и в журнал не попадает
        if (!after.equals(before)) {
            record(change, "UPDATED", before, after);
            LOG.info("Изменён студент " + isuId);
        }
        return after;
    }

    @Transactional
    public void delete(String isuId, Change change) {
        Student student = findOrThrow(isuId);
        repository.delete(student);
        record(change, "DELETED", StudentMapper.toResponse(student), null);
        LOG.info("Удалён студент " + isuId);
    }

    // Событие сохраняется в той же транзакции, что и изменение. Если транзакция откатится, события не будет.
    // После коммита StudentEventSender сразу отправляет его в Node-сервис (журнал и уведомления).
    private void record(Change change, String action, StudentResponse before, StudentResponse after) {
        StudentEvent event = new StudentEvent();
        event.setEventId(UUID.randomUUID().toString());
        event.setCreatedAt(LocalDateTime.now(ZoneOffset.UTC));
        event.setActor(change.actor());
        event.setAction(action);
        event.setIsuId(before != null ? before.isuId() : after.isuId());
        event.setSource(change.source());
        event.setBefore(before == null ? null : JsonConfig.JSONB.toJson(before));
        event.setAfter(after == null ? null : JsonConfig.JSONB.toJson(after));
        events.save(event);
        recorded.fire(event);
    }

    private Student findOrThrow(String isuId) {
        return repository.findById(isuId)
                .orElseThrow(() -> new ResourceNotFoundException("Студент с ИСУ " + isuId + " не найден"));
    }

    private static void checkDates(LocalDate checkIn, LocalDate checkOut) {
        LocalDate latestCheckIn = LocalDate.now().plusYears(1);

        if (checkIn.isBefore(EARLIEST_CHECK_IN) || checkIn.isAfter(latestCheckIn)) {
            throw new DataValidationException("check_in",
                    "Дата заселения — от 01.01.2000 до " + latestCheckIn.format(RU_DATE));
        }

        if (checkOut == null) {
            return;
        }

        if (!checkOut.isAfter(checkIn)) {
            throw new DataValidationException("check_out", "Дата выселения должна быть позже даты заселения");
        }

        LocalDate latestCheckOut = checkIn.plusYears(MAX_STAY_YEARS);
        if (checkOut.isAfter(latestCheckOut)) {
            throw new DataValidationException("check_out", "Дата выселения — не позже " + latestCheckOut.format(RU_DATE)
                    + ": проживание не дольше " + MAX_STAY_YEARS + " лет");
        }
    }
}
