/* Temporary tournament relay. The shared Firebase stores ciphertext only. */
const ArenaRefereeRelay = (() => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const utf8 = new TextEncoder();
    const decode = new TextDecoder();
    const digest = value => crypto.subtle.digest('SHA-256', utf8.encode(value));
    const encode = bytes => {
        let result = '';
        for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(result);
    };
    const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
    const random = (size = 16) => Array.from(crypto.getRandomValues(new Uint8Array(size)), byte => alphabet[byte & 31]).join('');

    function numericCode() {
        const sample = new Uint32Array(1);
        do { crypto.getRandomValues(sample); } while (sample[0] >= 4294000000);
        return String(sample[0] % 1000000).padStart(6, '0');
    }

    const validInvite = value => /^[A-HJ-NP-Z2-9]{24}$/.test(value);
    async function open(root, invite, code) {
        if (!validInvite(invite) || !/^\d{6}$/.test(code)) throw new Error('invalid-code');
        const secret = invite + ':' + code;
        const [name, material] = await Promise.all([digest('a7-room-v2:' + secret), digest('a7-key-v2:' + secret)]);
        const room = Array.from(new Uint8Array(name), byte => byte.toString(16).padStart(2, '0')).join('');
        const key = await crypto.subtle.importKey('raw', material, {name:'AES-GCM'}, false, ['encrypt','decrypt']);
        return {
            ref: root.child('refereeTemporary/' + room),
            async pack(value, context) {
                const iv = crypto.getRandomValues(new Uint8Array(12));
                const raw = await crypto.subtle.encrypt(
                    {name:'AES-GCM',iv,additionalData:utf8.encode(context)},key,utf8.encode(JSON.stringify(value)));
                const encoded = new Uint8Array(iv.length + raw.byteLength);
                encoded.set(iv);
                encoded.set(new Uint8Array(raw), iv.length);
                return encode(encoded);
            },
            async unpack(value, context) {
                if (typeof value !== 'string' || value.length > 300000) throw new Error('invalid-relay');
                const raw = bytes(value);
                const plain = await crypto.subtle.decrypt(
                    {name:'AES-GCM',iv:raw.slice(0,12),additionalData:utf8.encode(context)},key,raw.slice(12));
                return JSON.parse(decode.decode(plain));
            }
        };
    }
    return { random, numericCode, validInvite, open };
})();
