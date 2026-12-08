package ru.itmo.students.service;

import jakarta.annotation.Resource;
import jakarta.enterprise.concurrent.ManagedScheduledExecutorService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.context.Initialized;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import jakarta.json.Json;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonValue;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import ru.itmo.students.entity.StudentEvent;
import ru.itmo.students.repository.StudentEventRepository;

import java.io.StringReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.logging.Logger;

// Доставка событий из outbox (таблица student_events) в Node-сервис: журнал действий и уведомления.
// Гарантия «хотя бы один раз»: событие помечается доставленным только после ответа 200,
// при сбое отправляется повторно. Node отбрасывает повторы по event_id (идемпотентная обработка).
@ApplicationScoped
public class StudentEventSender {
    private static final Logger LOG = Logger.getLogger(StudentEventSender.class.getName());

    private static final int BATCH_SIZE = 100;
    private static final long POLL_SECONDS = 1;
    private static final long MAX_BACKOFF_SECONDS = 30;
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    @Resource
    ManagedScheduledExecutorService executor;

    @Inject
    StudentEventRepository repository;

    @Inject
    @ConfigProperty(name = "REALTIME_URL", defaultValue = "http://localhost:4000")
    String realtimeUrl;

    @Inject
    @ConfigProperty(name = "SERVICE_KEY")
    String serviceKey;

    private final HttpClient http = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(TIMEOUT)
            .build();

    private long backoffSeconds;
    private long nextAttemptAt;

    void onStart(@Observes @Initialized(ApplicationScoped.class) Object event) {
        executor.scheduleWithFixedDelay(this::deliverPending, POLL_SECONDS, POLL_SECONDS, TimeUnit.SECONDS);
    }

    // Не ждём следующего опроса: отправляем сразу после успешного коммита изменения
    void onRecorded(@Observes(during = TransactionPhase.AFTER_SUCCESS) StudentEvent event) {
        executor.execute(this::deliverPending);
    }

    // synchronized: опрос и отправка после коммита не должны отправлять одну пачку дважды одновременно
    synchronized void deliverPending() {
        if (System.currentTimeMillis() < nextAttemptAt) {
            return;
        }
        try {
            List<StudentEvent> batch;
            do {
                batch = repository.findUndelivered(BATCH_SIZE);
                if (batch.isEmpty()) {
                    break;
                }
                send(batch);
                repository.markDelivered(batch.stream().map(StudentEvent::getId).toList());
            } while (batch.size() == BATCH_SIZE);

            if (backoffSeconds > 0) {
                LOG.info("Связь с Node-сервисом восстановлена, события доставлены");
            }
            backoffSeconds = 0;
        } catch (Exception e) {
            // Растущая пауза между попытками, чтобы не засыпать недоступный сервис запросами
            backoffSeconds = Math.min(MAX_BACKOFF_SECONDS, Math.max(1, backoffSeconds * 2));
            nextAttemptAt = System.currentTimeMillis() + backoffSeconds * 1000;
            LOG.warning("Не удалось доставить события в Node-сервис, повтор через " + backoffSeconds + " с: " + e.getMessage());
        }
    }

    private void send(List<StudentEvent> batch) throws Exception {
        JsonArrayBuilder events = Json.createArrayBuilder();
        for (StudentEvent event : batch) {
            JsonObjectBuilder json = Json.createObjectBuilder()
                    .add("event_id", event.getEventId())
                    .add("at", event.getCreatedAt().atOffset(ZoneOffset.UTC).toString())
                    .add("actor", event.getActor())
                    .add("action", event.getAction())
                    .add("isu_id", event.getIsuId())
                    .add("source", event.getSource())
                    .add("before", parse(event.getBefore()))
                    .add("after", parse(event.getAfter()));
            events.add(json);
        }

        HttpRequest request = HttpRequest.newBuilder(URI.create(realtimeUrl + "/internal/events"))
                .timeout(TIMEOUT)
                .header("Content-Type", "application/json")
                .header("X-Service-Key", serviceKey)
                .POST(HttpRequest.BodyPublishers.ofString(events.build().toString()))
                .build();

        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IllegalStateException("ответ " + response.statusCode() + ": " + response.body());
        }
    }

    private static JsonValue parse(String json) {
        return json == null ? JsonValue.NULL : Json.createReader(new StringReader(json)).readValue();
    }
}
