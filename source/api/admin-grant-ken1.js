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
    const supplied = req.headers['x-admin-grant-key'] || '';
    if (expected.length < 32 || typeof supplied !== 'string') return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(supplied);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function bestItem(slot, heroClass) {
    return items
        .filter(item => item && item.type === 'trangbi' &&
            item.type2 === slot && item.id !== undefined && String(item.id) !== '0' &&
            (item.class === 'all' || item.class === heroClass))
        .sort((a, b) => Number(b.sucmanh || b.level || 0) - Number(a.sucmanh || a.level || 0))[0] || null;
}

module.exports = function(app) {
    app.get('/admin-grant-ken1', function(req, res) {
        res.type('html').send(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin grant Ken1</title><body style="font:16px system-ui;max-width:520px;margin:40px auto;padding:20px"><h2>Cấp trang bị cho Ken1</h2><p>Đảm bảo Ken1 đã đăng xuất khỏi game trước khi thực hiện.</p><input id="key" type="password" autocomplete="off" placeholder="ADMIN_GRANT_KEY" style="box-sizing:border-box;width:100%;padding:14px"><button id="go" style="margin-top:12px;padding:14px;width:100%">Cấp vàng và trang bị</button><pre id="out" style="white-space:pre-wrap"></pre><script>document.getElementById('go').onclick=async()=>{const b=document.getElementById('go'),o=document.getElementById('out');b.disabled=true;o.textContent='Đang xử lý...';try{const r=await fetch('/api/admin/grant-ken1',{method:'POST',headers:{'x-admin-grant-key':document.getElementById('key').value}});const d=await r.json();o.textContent=JSON.stringify(d,null,2)}catch(e){o.textContent='Lỗi kết nối: '+e.message}finally{b.disabled=false}};</script></body></html>`);
    });
    app.post('/api/admin/grant-ken1', async function(req, res) {
        if (!authorized(req)) return res.status(401).json({ ok: false, error: 'Unauthorized' });

        try {
            const rows = await new Promise((resolve, reject) => {
                db.query(
                    'SELECT id, name, info, tien, trangbi FROM nhanvat WHERE name = ? LIMIT 2',
                    [TARGET_NAME],
                    (err, result) => err ? reject(err) : resolve(result || [])
                );
            });

            if (rows.length !== 1) {
                return res.status(rows.length ? 409 : 404).json({
                    ok: false,
                    error: rows.length ? 'Tên nhân vật không duy nhất' : 'Không tìm thấy Ken1'
                });
            }

            const row = rows[0];

            // Do not mutate a character while it is online: the game loop can
            // overwrite Redis/MySQL with the in-memory player state.
            const onlinePlayer = await redis.getPlayer(row.id);
            if (onlinePlayer) {
                return res.status(409).json({
                    ok: false,
                    error: 'Ken1 đang online. Hãy đăng xuất hoàn toàn rồi thử lại.'
                });
            }

            const info = JSON.parse(row.info || '{}');
            const heroClass = info && info.coban && info.coban.type;
            if (!['traidat', 'namek', 'saiyan'].includes(heroClass)) {
                return res.status(409).json({ ok: false, error: 'Không xác định được hệ nhân vật' });
            }

            const equipment = {};
            for (const slot of SLOTS) {
                const item = bestItem(slot, heroClass);
                if (!item) {
                    return res.status(409).json({ ok: false, error: 'Thiếu vật phẩm hợp lệ cho ô ' + slot });
                }
                equipment[slot] = item.id;
            }

            const tien = JSON.parse(row.tien || '{}');
            tien.vang = Math.max(Number(tien.vang || 0), GOLD_FLOOR);
            const trangbi = Object.assign(
                { ao: 0, quan: 0, dau: 0, gang: 0, rada: 0, giay: 0, caitrang: 0 },
                JSON.parse(row.trangbi || '{}'),
                equipment
            );

            await new Promise((resolve, reject) => {
                db.query(
                    'UPDATE nhanvat SET tien = ?, trangbi = ? WHERE id = ?',
                    [JSON.stringify(tien), JSON.stringify(trangbi), row.id],
                    err => err ? reject(err) : resolve()
                );
            });

            return res.json({
                ok: true,
                character: TARGET_NAME,
                gold: tien.vang,
                equipment: SLOTS.map(slot => ({ slot, itemId: equipment[slot] })),
                note: 'Chỉ cập nhật vàng và ô trang bị; túi đồ và dữ liệu khác được giữ nguyên. Hãy đảm bảo Ken1 đã đăng xuất trước khi chạy.'
            });
        } catch (error) {
            console.error('Admin grant Ken1 failed:', error && (error.code || error.message));
            return res.status(500).json({ ok: false, error: 'Không thể cập nhật nhân vật' });
        }
    });
};
