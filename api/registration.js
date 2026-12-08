'use strict';

const { firebaseFetch } = require('../lib/arena-firebase');
const { register, summary } = require('../arena-registration');

module.exports = async (request,response) => {
    response.setHeader('Cache-Control','no-store');
    try {
        if (request.method === 'GET') {
            const [read,players] = await Promise.all([firebaseFetch('/registration'),firebaseFetch('/tournament/players')]);
            if (!read.ok || !players.ok) throw new Error('Registration read failed');
            return response.json(summary(await read.json(),await players.json() || []));
        }
        if (request.method !== 'POST') {
            response.setHeader('Allow','GET, POST');
            return response.status(405).end();
        }
        const input = request.body;
        if (!input || typeof input !== 'object' || Array.isArray(input))
            return response.status(400).json({error:'報名資料格式有誤。'});
        for (let attempt = 0; attempt < 5; attempt++) {
            const read = await firebaseFetch('',{headers:{'X-Firebase-ETag':'true'}});
            const etag = read.headers.get('etag');
            if (!read.ok || !etag) throw new Error('Registration read failed');
            const root = await read.json() || {};
            const result = register(root,input);
            if (result.error) return response.status(result.status || 400).json({error:result.error});
            if (result.unchanged) return response.json(result);
            const written = await firebaseFetch('',{
                method:'PUT', headers:{'If-Match':etag,'Content-Type':'application/json'},
                body:JSON.stringify(root)
            });
            if (written.ok) return response.status(201).json(result);
            if (written.status !== 412) throw new Error('Registration write failed');
        }
        return response.status(409).json({error:'名額正在更新，請重新確認後再送出。'});
    } catch (error) {
        console.error('A7 registration service:',error.message);
        return response.status(503).json({error:'目前無法連線，請稍後再試。'});
    }
};
