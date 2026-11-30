'use strict';

const crypto = require('node:crypto');
const { cert, getApps, initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const createEngine = require('../referee-match-engine');

const databaseURL = 'https://fir-config-276df-default-rtdb.asia-southeast1.firebasedatabase.app';
const roomPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9_-]{20}$/;

function firebaseRoot() {
    const credentials = JSON.parse(process.env.A7_FIREBASE_SERVICE_ACCOUNT || 'null');
    if (credentials?.project_id !== 'fir-config-276df') throw new Error('Firebase is not configured');
    const app = getApps()[0] || initializeApp({ credential: cert(credentials), databaseURL });
    return getDatabase(app).ref('a7Arena');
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

function applyCommand(data, room, id) {
    const gate = data?.refereeServer;
    const channel = data?.refereeTemporary?.[room];
    const pending = channel?.requests?.[id];
    if (!gate || gate.room !== room || !(gate.expiresAt > Date.now()) ||
        !/^[a-f0-9]{64}$/.test(gate.key) || typeof pending !== 'string' ||
        pending.length > 4096 || !data.tournament) return;

    const key = Buffer.from(gate.key, 'hex');
    const engine = createEngine(data.tournament);
    let request;
    try { request = decrypt(key, pending, 'request:' + id); } catch { return; }
    if (!engine.validRefereeIdentity(request?.uid) ||
        !['start', 'touch', 'finish', 'cancel'].includes(request.kind) ||
        !Number.isInteger(request.match) || request.match < 0 ||
        (request.stage !== 'D' && (!Number.isInteger(request.round) || request.round < 0))) return;

    const result = engine.apply(data, request, true);
    delete channel.requests[id];
    channel.replies ||= {};
    channel.replies[id] = encrypt(key, result, 'reply:' + id);
    if (result.ok) channel.state = encrypt(key, engine.project(gate.expiresAt), 'state');
    return data;
}

module.exports = async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET') {
        try {
            await firebaseRoot().child('refereeServer').once('value');
        } catch {
            return response.status(503).json({ready:false});
        }
        return response.status(200).json({ready:true});
    }
    if (request.method !== 'POST') return response.status(405).end();
    const {room, id} = request.body || {};
    if (typeof room !== 'string' || typeof id !== 'string' || !roomPattern.test(room) || !idPattern.test(id)) {
        return response.status(400).end();
    }

    let root, listener;
    try {
        root = firebaseRoot();
        await new Promise((resolve, reject) => {
            listener = root.on('value', resolve, reject);
        });
        const result = await root.transaction(data => applyCommand(data, room, id), undefined, false);
        return response.status(result.committed ? 204 : 409).end();
    } catch {
        return response.status(503).end();
    } finally {
        if (listener) root.off('value', listener);
    }
};
