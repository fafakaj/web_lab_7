import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WebSocket } from 'ws';

test(
    'Один сокет передаёт команды и файлы, проверяет роли и освобождает загрузку при обрыве',
    { timeout: 15000 },
    async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'rag-ws-'));
        const api = createServer((req, res) => {
            const username = req.headers.authorization?.split(' ')[1]?.split('.')[0];
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(
                JSON.stringify({
                    username,
                    role: username === 'archivist' ? 'ADMIN' : 'USER',
                }),
            );
        });
        api.listen(0, '127.0.0.1');
        await once(api, 'listening');
        process.env.SERVICE_KEY = 'test-key';
        process.env.BACKEND_URL = 'http://127.0.0.1:' + api.address().port;
        const { attachWebSocket, closeAll } = await import('../src/peers.js');
        const { ragService } = await import('../src/rag/service.js');
        const server = createServer();
        ragService(dir);
        attachWebSocket(server, () => {});
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        t.after(async () => {
            closeAll();
            server.close();
            api.closeAllConnections();
            api.close();
            await rm(dir, { recursive: true, force: true });
        });
        async function connect(username) {
            const payload = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 300 })).toString(
                'base64url',
            );
            const socket = new WebSocket('ws://127.0.0.1:' + server.address().port + '/realtime/ws', {
                headers: { Cookie: 'access_token=' + username + '.' + payload + '.test' },
            });
            await once(socket, 'open');
            let id = 0;
            function call(method, params = {}) {
                const requestId = ++id;
                return new Promise((resolve, reject) => {
                    const listen = (bytes) => {
                        const frame = JSON.parse(bytes);
                        if (frame.id !== requestId) return;
                        socket.off('message', listen);
                        if (frame.ok) resolve(frame.result);
                        else reject(Object.assign(Error(frame.error.message), frame.error));
                    };
                    socket.on('message', listen);
                    socket.send(JSON.stringify({ type: 'request', id: requestId, method, params }));
                });
            }
            return { socket, call };
        }
        const reader = await connect('reader');
        const status = await reader.call('rag.status');
        assert.equal(status.job, undefined);
        for (const method of ['rag.start', 'rag.upload.begin', 'rag.upload.finish'])
            await assert.rejects(reader.call(method), { status: 403 });

        const admin = await connect('archivist');
        const data = Buffer.from(
            JSON.stringify({ name: 'ВЯЗЬМА БАРАХОЛКА', messages: [{ id: 1, text: 'текст' }] }),
        );
        async function upload(bytes, declared = bytes.length) {
            const { job_id } = await admin.call('rag.upload.begin', { size: declared, name: 'test.json' });
            admin.socket.send(JSON.stringify({ kind: 'begin', job_id }));
            admin.socket.send(bytes.subarray(0, 3));
            admin.socket.send(bytes.subarray(3));
            admin.socket.send(JSON.stringify({ kind: 'end', job_id }));
            return admin.call('rag.upload.finish', { job_id });
        }
        const saved = await upload(data);
        assert.equal(saved.count, 1);
        await assert.rejects(upload(Buffer.from('{broken}')), { status: 400 });
        await assert.rejects(upload(data, data.length + 1));
        assert.deepEqual((await admin.call('rag.status')).upload, saved);
        const pending = await admin.call('rag.upload.begin', { size: 32, name: 'interrupted.json' });
        await assert.rejects(admin.call('rag.upload.begin', { size: 32, name: 'duplicate.json' }), {
            status: 409,
        });
        admin.socket.send(JSON.stringify({ kind: 'begin', job_id: pending.job_id }));
        admin.socket.send(Buffer.from('123'));
        const closed = once(admin.socket, 'close');
        admin.socket.terminate();
        await closed;
        const next = await connect('archivist');
        assert.deepEqual((await next.call('rag.status')).upload, saved);
        assert.equal((await reader.call('rag.status')).upload, undefined);
    },
);
