'use strict';

const crypto = require('crypto');
const db = require('../Model/mysqli');
const redis = require('../Model/redis');
const items = require('../Model/base/item');

const TARGET_NAME = 'Ken1';
const GOLD_FLOOR = 2000000000;
const SLOTS = ['ao', 'quan', 'dau', 'gang', 'rada', 'giay', 'caitrang'];

function authorized(req) {
    const expected = process.env.ADMIN_GRANT_KEY || '';
    const supplied = req.headers['x-admin-grant-key-b64'] || '';
    if (expected.length < 32 || typeof supplied !== 'string' || !/^[A-Za-z0-9_-]+$/.test(supplied)) return false;
    let decoded;
    try { decoded = Buffer.from(supplied, 'base64url'); } catch (_) { return false; }
    const a = Buffer.from(expected, 'utf8');
    return a.length === decoded.length && crypto.timingSafeEqual(a, decoded);
}

function parseJson(value, fallback) {
    if (value && typeof value === 'object') return value;
    try { return JSON.parse(value || ''); } catch (_) { return fallback; }
}

// Prefer the strongest stat package, using item power as a tie-breaker.
function scoreItem(item) {
    const stats = item.info || {};
    const keys = [
        'hp', 'ki', 'sucdanh', 'giap', 'chimang', 'hoiki', 'hoimau',
        'hutki', 'hutmau', 'phandon', 'hoichieu', 'hoiki30s', 'hoihp30s',
        'gochp', 'gocki', 'gocsucdanh', 'gocgiap'
    ];
    const statScore = keys.reduce((sum, key) => sum + (Number(stats[key]) || 0), 0);
    return statScore * 1000000 + (Number(item.sucmanh) || 0);
}

function bestItem(slot, heroClass) {
    return items
        .filter(item => item && item.type === 'trangbi' &&
            item.type2 === slot && item.id !== undefined && String(item.id) !== '0' &&
            (item.class === 'all' || item.class === heroClass) &&
            item.info && typeof item.info === 'object')
        .sort((a, b) => scoreItem(b) - scoreItem(a))[0] || null;
}

function query(sql, params) {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (err, result) => err ? reject(err) : resolve(result || []));
    });
}

module.exports = function(app) {
    app.get('/admin-grant-ken1', function(req, res) {
        res.type('html').send(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin grant Ken1</title><body style="font:16px system-ui;max-width:520px;margin:40px auto;padding:20px"><h2>Cấp vàng và trang bị Ken1</h2><p>Ken1 phải đăng xuất hoàn toàn khỏi game trước khi cấp.</p><input id="key" type="password" autocomplete="off" placeholder="Khóa admin riêng" style="box-sizing:border-box;width:100%;padding:14px"><button id="go" style="margin-top:12px;padding:14px;width:100%">Cấp vàng và trang bị</button><pre id="out" style="white-space:pre-wrap"></pre><script>document.getElementById('go').onclick=async()=>{const b=document.getElementById('go'),o=document.getElementById('out');let stage='đọc khóa';b.disabled=true;o.textContent='Đang kiểm tra...';try{const key=document.getElementById('key').value.trim();if(!key){throw new Error('Chưa nhập khóa Admin')}const bytes=new TextEncoder().encode(key);let binary='';bytes.forEach(v=>binary+=String.fromCharCode(v));const encoded=btoa(binary).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');stage='gửi yêu cầu đến máy chủ';const r=await fetch('/api/admin/grant-ken1',{method:'POST',headers:{'x-admin-grant-key-b64':encoded,'Accept':'application/json'},credentials:'same-origin'});stage='đọc phản hồi máy chủ';const raw=await r.text();let d;try{d=JSON.parse(raw)}catch(_){d={ok:false,error:'Máy chủ không trả JSON hợp lệ',status:r.status,url:r.url,contentType:r.headers.get('content-type'),responsePreview:raw.slice(0,600)}}o.textContent=JSON.stringify({httpStatus:r.status,...d},null,2)}catch(e){o.textContent='Lỗi tại bước '+stage+': '+(e&&e.name?e.name+': ':'')+(e&&e.message?e.message:String(e))}finally{b.disabled=false}};</script></body></html>`);
    });

    app.post('/api/admin/grant-ken1', async function(req, res) {
        if (!authorized(req)) return res.status(401).json({ ok: false, error: 'Không được phép' });

        try {
            const rows = await query(
                'SELECT id, name, info, tien, trangbi, ruong FROM nhanvat WHERE name = ? LIMIT 2',
                [TARGET_NAME]
            );
            if (rows.length !== 1) {
                return res.status(rows.length ? 409 : 404).json({
                    ok: false,
                    error: rows.length ? 'Có nhiều nhân vật tên Ken1; dừng để tránh cấp nhầm.' : 'Không tìm thấy Ken1.'
                });
            }

            const row = rows[0];
            // Fail closed: if Redis cannot be checked, do not risk overwriting an online character.
            let onlinePlayer;
            try {
                // Read through the Redis client directly. The legacy getPlayer()
                // wrapper does not forward rejected Redis promises to its caller,
                // which can leave an unhandled rejection and terminate a worker.
                const onlineRaw = await redis.client.get('users:' + row.id);
                onlinePlayer = onlineRaw ? JSON.parse(onlineRaw) : null;
            } catch (_) {
                return res.status(503).json({ ok: false, error: 'Không kiểm tra được trạng thái online; chưa thay đổi dữ liệu.' });
            }
            if (onlinePlayer) {
                return res.status(409).json({ ok: false, error: 'Ken1 đang online. Hãy đăng xuất hoàn toàn rồi thử lại.' });
            }

            const info = parseJson(row.info, {});
            const heroClass = info && info.coban && info.coban.type;
            if (!['traidat', 'namek', 'saiyan'].includes(heroClass)) {
                return res.status(409).json({ ok: false, error: 'Không xác định được hệ nhân vật Ken1.' });
            }

            const tien = parseJson(row.tien, {});
            const ruong = parseJson(row.ruong, {});
            const trangbi = parseJson(row.trangbi, {});
            if (!Array.isArray(ruong.item)) ruong.item = [];

            const chosen = {};
            for (const slot of SLOTS) {
                const baseItem = bestItem(slot, heroClass);
                if (!baseItem) {
                    return res.status(409).json({ ok: false, error: 'Không tìm thấy trang bị hợp lệ cho ô ' + slot + '.' });
                }
                chosen[slot] = baseItem;
            }

            // Refuse a repeat grant when all seven slots already point to valid equipment.
            const alreadyComplete = SLOTS.every(slot => {
                const equipped = ruong.item.find(entry => entry.id == trangbi[slot]);
                return equipped && equipped.active === 'trangbi' &&
                    String(equipped.item) === String(chosen[slot].id);
            });
            if (alreadyComplete) {
                return res.status(409).json({ ok: false, error: 'Ken1 đã có bộ trang bị này; không cấp trùng.' });
            }

            // Keep previously equipped items: move them back to the bag before replacing them.
            const oldEquipped = [];
            for (const slot of SLOTS) {
                const oldId = trangbi[slot];
                if (!oldId) continue;
                const oldItem = ruong.item.find(entry => entry.id == oldId);
                if (oldItem && oldItem.active === 'trangbi' && !oldEquipped.includes(oldItem)) {
                    oldEquipped.push(oldItem);
                }
            }
            const bagUsed = ruong.item.filter(entry => entry.active === 'hanhtrang').length;
            if (bagUsed + oldEquipped.length > (Number(ruong.slot) || 20)) {
                return res.status(409).json({ ok: false, error: 'Túi đồ không đủ chỗ để giữ lại trang bị cũ; chưa thay đổi dữ liệu.' });
            }
            for (const oldItem of oldEquipped) {
                oldItem.active = 'hanhtrang';
                oldItem.lastTime = Date.now();
            }

            // Each equipped slot points to an owned inventory-instance ID.
            const granted = [];
            for (const slot of SLOTS) {
                const baseItem = chosen[slot];
                const instanceId = crypto.randomBytes(8).toString('hex');
                ruong.item.push({
                    id: instanceId,
                    active: 'trangbi',
                    item: baseItem.id,
                    soluong: 1,
                    lastTime: Date.now(),
                    khoa: Number(baseItem.khoa) || 0,
                    level: Number(baseItem.level) || 0,
                    sao: Number(baseItem.sao) || 0,
                    saotrong: Number(baseItem.saotrong) || 0,
                    info: Object.assign({}, baseItem.info)
                });
                trangbi[slot] = instanceId;
                granted.push({ slot, name: baseItem.name, itemId: baseItem.id, instanceId });
            }

            tien.vang = Math.max(Number(tien.vang) || 0, GOLD_FLOOR);

            // Update only the three JSON columns involved; all other character fields remain untouched.
            const result = await query(
                'UPDATE nhanvat SET tien = ?, trangbi = ?, ruong = ? WHERE id = ? AND name = ?',
                [JSON.stringify(tien), JSON.stringify(trangbi), JSON.stringify(ruong), row.id, TARGET_NAME]
            );
            if (result.affectedRows !== 1) {
                return res.status(409).json({ ok: false, error: 'Không xác nhận được đúng một dòng dữ liệu; cần kiểm tra thủ công.' });
            }

            return res.json({
                ok: true,
                character: TARGET_NAME,
                gold: tien.vang,
                equipment: granted,
                inventoryAdded: granted.length,
                note: 'Đã ghi vàng và 7 món vào kho nhân vật ở trạng thái đang mặc, đúng cấu trúc của game. Dữ liệu khác được giữ nguyên.'
            });
        } catch (error) {
            console.error('Admin grant Ken1 failed:', error && (error.code || error.message));
            return res.status(500).json({ ok: false, error: 'Lỗi máy chủ; chưa thể xác nhận cấp thành công.' });
        }
    });
};
