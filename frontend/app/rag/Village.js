'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRealtime } from '@/components/RealtimeProvider';

const names = {
    book: 'Барахолка',
    price: 'С ценой в ₽',
    recent: 'За 30 дней',
    hideSold: 'Скрыть проданное',
    negotiable: 'Возможен торг',
    reduced: 'Цена снижена',
    reset: 'Сбросить фильтры',
    upload: 'Сундук с выгрузкой',
    start: 'Построить индекс',
    journal: 'Журнал архивариуса',
};
const emptyFilters = { price: false, recent: false, hideSold:false, negotiable:false, reduced:false, kind:'', minPrice:null, maxPrice:null };
const kinds = {sale:'Продают',buy:'Покупают',exchange:'Обмен',free:'Отдают бесплатно'};
const displayDay = (s) => s?.split('-').reverse().join('.');
const conditions = (f) =>
    [f.price && names.price, f.recent && names.recent, f.hideSold && names.hideSold,
        f.negotiable && names.negotiable, f.reduced && names.reduced, kinds[f.kind],
        f.minPrice != null && 'от '+f.minPrice+' ₽', f.maxPrice != null && 'до '+f.maxPrice+' ₽']
        .filter(Boolean).join(' · ') || 'Все объявления';
export default function Village({ admin }) {
    const { client, status } = useRealtime();
    const connection = status === 'online' ? 'На связи' : status === 'reconnecting' ? 'Связь прервана' : 'Подключение';
    const [panel, setPanel] = useState(null),
        [leaf, setLeaf] = useState(0),
        [filters, setFilters] = useState(emptyFilters),
        [question, setQuestion] = useState(''),
        [result, setResult] = useState(null);
    const [state, setState] = useState({}),
        [hint, setHint] = useState(null);
    const [upload, setUpload] = useState(null),
        [work, setWork] = useState(''),
        [asking, setAsking] = useState(false),
        [error, setError] = useState(''),
        [sceneError, setSceneError] = useState(false),
        [ready, setReady] = useState(false);
    const game = useRef(null),
        bridge = useRef(null),
        file = useRef(null),
        field = useRef(null),
        closeBtn = useRef(null),
        bookBtn = useRef(null),
        adminBtn = useRef(null),
        restorePanel = useRef(null),
        opener = useRef('toolbar');
    const running = ['running', 'queued'].includes(state.phase),
        active = state.active,
        job = state.job;
    const stateText =
        connection !== 'На связи'
            ? connection
            : running
              ? active
                  ? 'Идёт пересборка · поиск доступен'
                  : 'Идёт индексация'
              : state.phase === 'failed'
                ? active
                    ? 'Ошибка сборки · поиск доступен'
                    : 'Ошибка сборки'
                : active
                  ? 'Поиск готов'
                  : 'Индекса пока нет';
    function open(p, source='toolbar') {
        if (!panel) opener.current = source;
        setLeaf(0);
        setError('');
        if (document.pointerLockElement) document.exitPointerLock();
        setPanel(p);
    }
    function close() {
        restorePanel.current = panel;
        setPanel(null);
        setHint(null);
    }
    useEffect(() => {
        if (!panel) {
            if (restorePanel.current) {
                if (opener.current === 'world') game.current?.contentWindow?.focus();
                else (restorePanel.current === 'book' ? bookBtn : adminBtn).current?.focus();
            }
            restorePanel.current = null;
            return;
        }
        (panel === 'book' && !matchMedia('(max-width: 670px)').matches ? field : closeBtn).current?.focus();
        function key(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                close();
                return;
            }
            if (e.key !== 'Tab') return;
            const controls = [
                ...document.querySelectorAll('.v-book button:not(:disabled), .v-book textarea'),
            ].filter(el => el.getClientRects().length);
            const edge = e.shiftKey ? controls[0] : controls.at(-1);
            if (document.activeElement === edge) {
                e.preventDefault();
                (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
            }
        }
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [panel]);
    useEffect(() => {
        if (status !== 'online') return;
        let disposed = false;
        const off = client.on('rag', setState);
        client.request('rag.status').then(snapshot => {
            if (disposed) return;
            setState(snapshot);
            setUpload(snapshot.upload || null);
        }).catch(e => { if (!disposed) setError(e.message); });
        return () => {
            disposed = true;
            off();
            if (client.status === 'online') client.request('rag.unsubscribe').catch(() => {});
        };
    }, [client, status]);
    async function selectFile(e) {
        const selected = e.target.files?.[0];
        e.target.value = '';
        if (!selected) return;
        setWork('Проверяю JSON');
        setError('');
        try {
            if (status !== 'online') throw Error('Нет соединения с архивом');
            const { job_id } = await client.request('rag.upload.begin', { name: selected.name, size: selected.size });
            await client.sendFile(job_id, selected);
            setUpload(await client.request('rag.upload.finish', { job_id }));
        } catch (e) {
            setError(e.message);
        } finally {
            setWork('');
        }
    }
    async function start(source='toolbar') {
        open('journal',source);
        if (running) return;
        if (status !== 'online') { setError('Нет соединения с архивом'); return; }
        if (!upload) {
            setError('Сначала выберите JSON в сундуке');
            return;
        }
        setWork('Ставлю задачу в очередь');
        try {
            await client.request('rag.start', { token: upload.token });
        } catch (e) {
            setError(e.message);
        } finally {
            setWork('');
        }
    }
    async function ask(e) {
        e.preventDefault();
        if (!question.trim() || asking) return;
        setAsking(true);
        setError('');
        const applied = { ...filters };
        try {
            if (status !== 'online') throw Error('Нет соединения с архивом');
            const response = await client.request('rag.ask', { question, filters: applied });
            setResult({ ...response, filters: applied, question });
            setLeaf(1);
        } catch (e) {
            setError(e.message);
        } finally {
            setAsking(false);
        }
    }
    function act(id, source) {
        if (['price','recent','hideSold','negotiable','reduced'].includes(id)) setFilters((f) => ({ ...f, [id]: !f[id] }));
        else if (id === 'reset') setFilters(emptyFilters);
        else if (id === 'book') open('book',source);
        else if (!admin) {
            open('restricted',source);
        } else if (id === 'start') start(source);
        else {
            open('journal',source);
            if (id === 'upload') file.current?.click();
        }
    }
    const booth = admin && job ? job.stage + ' · ' + job.done + '/' + job.total : stateText;
    const range = active ? displayDay(active.since) + ' – ' + displayDay(active.last) : '';
    bridge.current = {
        act,
        state: { type: 'lab.state', admin, open: Boolean(panel), restoreWorldFocus: opener.current === 'world', filters, stateText, booth, running, active: Boolean(active), range },
    };
    function syncWorld() {
        game.current?.contentWindow?.postMessage(bridge.current.state, window.location.origin);
    }
    useEffect(() => {
        function receive(event) {
            if (event.origin !== window.location.origin || event.source !== game.current?.contentWindow) return;
            const message = event.data;
            if (message?.type === 'agentcraft.ready') {
                setSceneError(false);
                setReady(true);
                syncWorld();
            } else if (message?.type === 'agentcraft.error') {
                setSceneError(true);
                setHint(null);
            } else if (message?.type === 'agentcraft.hint') {
                setHint(Object.hasOwn(names, message.action) ? message.action : null);
            } else if (message?.type === 'agentcraft.action' && !bridge.current.state.open && Object.hasOwn(names, message.action)) {
                bridge.current.act(message.action, 'world');
            }
        }
        window.addEventListener('message', receive);
        return () => window.removeEventListener('message', receive);
    }, []);
    useEffect(syncWorld, [admin, panel, filters, stateText, booth, running, active]);
    const updated =
        result && (conditions(filters) !== conditions(result.filters) || question !== result.question);
    return (
        <div className="village">
            <iframe ref={game} className="v-game" title="Игровой мир AgentCraft"
                    src="/agentcraft/index.html" onLoad={syncWorld} tabIndex={panel ? -1 : 0} />
            <div className="v-top">
                <Link href="/students" className="v-exit">
                    ← К проекту
                </Link>
                <span className="v-status">
                    <i data-phase={state.phase} />
                    {stateText}
                </span>
            </div>
            {!panel && (
                <>
                    <div className="v-controls">
                        {(error || sceneError || hint || !ready) && <div className="v-tip" role="status">
                            {error || (sceneError ? 'Мир не загрузился. Барахолку можно открыть кнопкой «Книга».' : hint ? 'E · ' + names[hint] : 'Загружаю мир…')}
                        </div>}
                        <div className="v-toolbar">
                            <button ref={bookBtn} onClick={() => open('book')}>
                                ▤　Книга
                            </button>
                            {admin && <button ref={adminBtn} onClick={() => open('journal')}>▧　Архивариус</button>}
                        </div>
                    </div>
                </>
            )}
            <input hidden ref={file} type="file" accept=".json,application/json" onChange={selectFile} />
            {panel && (
                <div className="v-shade">
                    <section
                        className="v-book" data-leaf={leaf} data-panel={panel}
                        role="dialog"
                        aria-modal="true"
                        aria-label={panel === 'book' ? 'Книга барахолки' : 'Будка архивариуса'}
                    >
                        <button ref={closeBtn} className="v-close" onClick={close} aria-label="Закрыть книгу">
                            ×
                        </button>
                        {panel !== 'restricted' && <nav className="v-pages" aria-label="Страницы книги">
                            {(panel === 'book' ? ['Вопрос', 'Ответ'] : ['Архив', 'Журнал']).map((title,i) =>
                                <button type="button" key={title} aria-pressed={leaf===i} onClick={()=>setLeaf(i)}>{i===0?'◂ ':''}{title}{i===1?' ▸':''}</button>)}
                        </nav>}
                        {panel === 'book' ? (
                            <>
                                <div className="v-leaf">
                                    <div className="v-kicker">Книга объявлений</div>
                                    <h2>Барахолка</h2>
                                    <form onSubmit={ask}>
                                        <label htmlFor="market-question">Что вы ищете?</label>
                                        <textarea
                                            ref={field}
                                            id="market-question"
                                            rows={3}
                                            maxLength={1500}
                                            placeholder="Например, сколько стоит велосипед?"
                                            value={question}
                                            onChange={(e) => setQuestion(e.target.value)}
                                        />
                                        <div className="v-switches">
                                            {['price', 'recent'].map((k) => (
                                                <button
                                                    type="button"
                                                    className="v-switch"
                                                    aria-pressed={filters[k]}
                                                    key={k}
                                                    onClick={() => act(k)}
                                                >
                                                    {names[k]}
                                                </button>
                                            ))}
                                            <button
                                                type="button"
                                                className="v-link"
                                                onClick={() => act('reset')}
                                            >
                                                Сбросить
                                            </button>
                                        </div>
                                        {active?.offers && (
                                            <details className="v-filters">
                                                <summary>Уточнить поиск</summary>
                                                <div className="v-range">
                                                    <select aria-label="Вид объявления" value={filters.kind}
                                                        onChange={e => setFilters({...filters,kind:e.target.value})}>
                                                        <option value="">Все объявления</option>
                                                        {Object.entries(kinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                                                    </select>
                                                    {['minPrice','maxPrice'].map((k,i) => (
                                                        <label key={k}>{i ? 'До, ₽' : 'От, ₽'}
                                                            <input type="number" min="0" step="0.01" value={filters[k] ?? ''}
                                                                onChange={e => setFilters({...filters,[k]:e.target.value==='' ? null : Number(e.target.value)})} />
                                                        </label>
                                                    ))}
                                                </div>
                                                <div className="v-switches">
                                                    {['hideSold','negotiable','reduced'].map(k => (
                                                        <button type="button" className="v-switch" aria-pressed={filters[k]}
                                                            key={k} onClick={() => act(k)}>{names[k]}</button>
                                                    ))}
                                                </div>
                                                <small>Без отметки о продаже товар может быть уже недоступен.</small>
                                            </details>
                                        )}
                                        {active && (
                                            <small>
                                                {filters.recent ? 'Последние 30 дней' : 'Период архива'} · {displayDay(filters.recent ? active.since : active.first)} —{' '}
                                                {displayDay(active.last)}
                                            </small>
                                        )}
                                        <button
                                            className="v-primary"
                                            disabled={status !== 'online' || asking || !active || !question.trim()}
                                        >
                                            {asking ? 'Ищу в архиве…' : updated ? 'Искать снова' : 'Спросить'}
                                        </button>
                                    </form>
                                    {!active && <p>{stateText}</p>}
                                    {error && <p role="alert">{error}</p>}
                                </div>
                                <div className="v-leaf v-sources" aria-live="polite">
                                    <div className="v-kicker">Архив Вязьмы</div>
                                    <h2>Ответ</h2>
                                    {result && <div className="v-answer">
                                        <small>{result.question} · {conditions(result.filters)}</small>
                                        <p>{result.answer}</p>
                                        {result.missing && <p>Не указано: {result.missing}</p>}
                                    </div>}
                                    {result && <h3>Источники</h3>}
                                    {result?.sources?.length ? (
                                        result.sources.map((s) => (
                                            <article key={s.id + ':' + s.quote}>
                                                <strong>{s.author}</strong>
                                                <small>
                                                    {new Date(s.date).toLocaleString('ru-RU', {
                                                        timeZone: 'Europe/Moscow',
                                                    })}{' '}
                                                    МСК · ID {s.id}
                                                </small>
                                                <blockquote>{s.quote}</blockquote>
                                            </article>
                                        ))
                                    ) : (
                                        <p>
                                            {result
                                                ? 'Подтверждающих сообщений нет.'
                                                : 'Задайте вопрос на первой странице. Здесь появятся ответ и цитата из объявления.'}
                                        </p>
                                    )}
                                </div>
                            </>
                        ) : panel === 'journal' && admin ? (
                            <>
                                <div className="v-leaf">
                                    <div className="v-kicker">Будка архивариуса</div>
                                    <h2>Архив площади</h2>
                                    {active ? (
                                        <dl>
                                            <dt>Период</dt>
                                            <dd>
                                                {displayDay(active.first)} — {displayDay(active.last)}
                                            </dd>
                                            <dt>Текстовых сообщений / фрагментов</dt>
                                            <dd>
                                                {active.count} / {active.total}
                                            </dd>
                                            {active.offers ? <>
                                                {active.vectorCount != null && <>
                                                    <dt>Поисковых векторов</dt>
                                                    <dd>{active.vectorCount}</dd>
                                                </>}
                                                <dt>Связанных уточнений / повторов</dt>
                                                <dd>{active.merged} / {active.repeats}</dd>
                                                <dt>Отмечено проданными</dt><dd>{active.sold}</dd>
                                            </> : <dd>Для поиска по товарам пересоберите индекс.</dd>}
                                            <dt>Индекс собран</dt>
                                            <dd>{new Date(active.built).toLocaleString('ru-RU')}</dd>
                                        </dl>
                                    ) : (
                                        <p>Индекса пока нет</p>
                                    )}
                                    <button disabled={status !== 'online' || !!work} onClick={() => file.current?.click()}>
                                        Открыть сундук · выбрать JSON
                                    </button>
                                    {upload && (
                                        <p>
                                            {upload.name} · проверено записей: {upload.count}
                                        </p>
                                    )}
                                    <button
                                        className="v-primary"
                                        disabled={status !== 'online' || !!work || (!upload && !running)}
                                        onClick={()=>start()}
                                    >
                                        {running
                                            ? 'Показать текущую задачу'
                                            : state.phase === 'failed'
                                              ? 'Повторить сборку'
                                              : 'Построить индекс'}
                                    </button>
                                    {work && <p role="status">{work}</p>}
                                    {error && <p role="alert">{error}</p>}
                                </div>
                                <div className="v-leaf">
                                    <div className="v-kicker">Кафедра</div>
                                    <h2>Журнал сборки</h2>
                                    {job ? (
                                        <>
                                            <small>ID {job.id}</small>
                                            <h3>{job.stage}</h3>
                                            <progress max={job.total || 1} value={job.done} />
                                            <p>
                                                {job.done} / {job.total} фрагментов
                                            </p>
                                            <p>{job.file}</p>
                                            {job.error && <p role="alert">{job.error}</p>}
                                        </>
                                    ) : (
                                        <p>Задач пока нет.</p>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="v-leaf">
                                <h2>Будка архивариуса</h2>
                                <p>Управление архивом доступно администратору.</p>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}
