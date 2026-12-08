'use strict';

const crypto = require('node:crypto');
const createEngine = require('../referee-match-engine');

const roomPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9_-]{20}$/;

const { firebaseFetch } = require('../lib/arena-firebase');

async function processCommand(room, id, payload) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const read = await firebaseFetch('', {headers:{'X-Firebase-ETag':'true'}});
        const etag = read.headers.get('etag');
        if (!read.ok || !etag) throw new Error('Firebase read failed: ' + read.status);
        const updated = applyCommand(await read.json(), room, id, payload);
        if (!updated) return false;
        const write = await firebaseFetch('', {
            method:'PUT',
            headers:{'If-Match':etag,'Content-Type':'application/json'},
            body:JSON.stringify(updated.data)
        });
        if (write.ok) return updated.reply;
        if (write.status !== 412) throw new Error('Firebase update failed: ' + write.status);
    }
    return false;
}

function encrypt(key, payload, context) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
    return Buffer.concat([iv, encrypted, cipher.getAuthTag()]).toString('base64');
}

function decrypt(key, payload, context) {
    const bytes = Buffer.from(payload, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(bytes.subarray(-16));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]));
}

function applyCommand(data, room, id, payload) {
    const gate = data?.refereeServer;
    const channel = data?.refereeTemporary?.[room];
    const pending = payload ?? channel?.requests?.[id];
    if (!gate || !channel || gate.room !== room || !(gate.expiresAt > Date.now()) ||
        !/^[a-f0-9]{64}$/.test(gate.key) || typeof pending !== 'string' ||
        pending.length > 4096 || !data.tournament) return;

    const key = Buffer.from(gate.key, 'hex');
    const engine = createEngine(data.tournament);
    let request;
    try { request = decrypt(key, pending, 'request:' + id); } catch { return; }
    if (!engine.validRefereeIdentity(request?.uid) ||
        !['start', 'touch', 'finish', 'cancel', 'cancel-list', 'correct'].includes(request.kind) ||
        !Number.isInteger(request.match) || request.match < 0 ||
        (request.stage !== 'D' && (!Number.isInteger(request.round) || request.round < 0))) return;

    const result = engine.apply(data, request, true);
    const reply = encrypt(key, result, 'reply:' + id);
    if (payload === undefined) {
        delete channel.requests[id];
        channel.replies ||= {};
        channel.replies[id] = reply;
    }
    if (result.ok) channel.state = encrypt(key, engine.project(gate.expiresAt), 'state');
    return {data,reply};
}

module.exports = async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET') {
        try {
            const check = await firebaseFetch('/refereeServer');
            if (!check.ok) throw new Error('Firebase read failed: ' + check.status);
        } catch (error) {
            const detail = /^(credential_(missing|invalid_json|wrong_project)|Firebase (OAuth rejected|read failed): \d{3})$/.test(error.message)
                ? error.message : 'connection_failed';
            return response.status(503).json({ready:false,detail});
        }
        return response.status(200).json({ready:true});
    }
    if (request.method !== 'POST') return response.status(405).end();
    const {room, id, payload, code} = request.body || {};
    if (typeof code === 'string' && /^\d{6}$/.test(code)) {
        try {
            const result = await firebaseFetch('/refereeServer');
            if (!result.ok) return response.status(503).end();
            const gate = await result.json();
            if (gate?.code !== code || !(gate.expiresAt > Date.now())) return response.status(403).end();
            return response.status(200).json({invite:gate.invite});
        } catch {
            return response.status(503).end();
        }
    }
    if (typeof room !== 'string' || typeof id !== 'string' || !roomPattern.test(room) || !idPattern.test(id)) {
        return response.status(400).end();
    }

    try {
        const reply = await processCommand(room, id, payload);
        if (!reply) return response.status(409).end();
        return payload === undefined ? response.status(204).end() : response.status(200).json({reply});
    } catch {
        return response.status(503).end();
    }
};
