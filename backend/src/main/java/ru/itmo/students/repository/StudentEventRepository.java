package ru.itmo.students.repository;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.transaction.Transactional;
import ru.itmo.students.entity.StudentEvent;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

@ApplicationScoped
public class StudentEventRepository {
    @PersistenceContext(unitName = "students")
    private EntityManager em;

    public void save(StudentEvent event) {
        em.persist(event);
    }

    // В порядке создания: Node-сервис записывает события в журнал в том же порядке
    public List<StudentEvent> findUndelivered(int limit) {
        return em.createQuery("SELECT e FROM StudentEvent e WHERE e.deliveredAt IS NULL ORDER BY e.id", StudentEvent.class)
                .setMaxResults(limit)
                .getResultList();
    }

    @Transactional
    public void markDelivered(List<Long> ids) {
        em.createQuery("UPDATE StudentEvent e SET e.deliveredAt = :now WHERE e.id IN :ids")
                .setParameter("now", LocalDateTime.now(ZoneOffset.UTC))
                .setParameter("ids", ids)
                .executeUpdate();
    }
}
