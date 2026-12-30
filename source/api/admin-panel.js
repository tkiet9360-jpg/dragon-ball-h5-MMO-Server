'use strict';

const crypto = require('crypto');
const db = require('../Model/mysqli');
const redis = require('../Model/redis');
const items = require('../Model/base/item');

function authorized(req) {
    const expected = process.env.ADMIN_GRANT_KEY || '';
    const supplied = req.headers['x-admin-grant-key-b64'] || '';
    if (expected.length < 32 || typeof supplied !== 'string' || !/^[A-Za-z0-9_-]+$/.test(supplied)) return false;
    let decoded;
    try { decoded = Buffer.from(supplied, 'base64url'); } catch (_) { return false; }
    const a = Buffer.from(expected, 'utf8');
    return a.length === decoded.length && crypto.timingSafeEqual(a, decoded);
}
function query(sql, params) {
    return new Promise((resolve, reject) => db.query(sql, params, (err, result) => err ? reject(err) : resolve(result || [])));
}
function parseJson(value, fallback) {
    if (value && typeof value === 'object') return value;
    try { return JSON.parse(value || ''); } catch (_) { return fallback; }
}
function sendError(res, status, error) {
    return res.status(status).json({ ok: false, error });
}

const page = String.raw`<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101522"><title>Dragon Boy H5 • Admin</title>
<style>
:root{color-scheme:dark;--bg:#0b1020;--panel:#151d30;--line:#293650;--gold:#f2c46d;--muted:#aab5c8;--green:#47d7a0;--red:#ff7777}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top,#1b2945 0,#0b1020 55%);color:#f5f7fb;font:15px system-ui,-apple-system,sans-serif;min-height:100vh}
main{max-width:1050px;margin:auto;padding:22px 15px 60px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px}
h1{font-size:24px;margin:0;color:var(--gold)}.sub{color:var(--muted);font-size:13px;margin-top:5px}
.panel{background:linear-gradient(145deg,#18233a,#111a2b);border:1px solid var(--line);border-radius:17px;padding:17px;margin:14px 0;box-shadow:0 12px 35px #0004}
h2{font-size:17px;margin:0 0 14px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.field{display:flex;flex-direction:column;gap:6px}
label{color:var(--muted);font-size:13px}input,select{width:100%;border:1px solid #3a4965;background:#0d1526;color:#fff;border-radius:10px;padding:12px;font:inherit;min-width:0}
button{border:0;border-radius:10px;background:linear-gradient(120deg,#f6d58c,#d69b42);color:#251a08;font-weight:750;padding:12px 16px;font:inherit;cursor:pointer}
button:disabled{opacity:.5;cursor:wait}.secondary{background:#273650;color:#e8edf8;border:1px solid #3b4b68}.danger{background:#512b35;color:#ffdce0}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.status{white-space:pre-wrap;color:var(--muted);font-size:13px;margin-top:12px}
.results{display:grid;gap:8px;margin-top:12px}.entry{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:11px;border:1px solid var(--line);border-radius:11px;background:#0f1728}
.entry strong{display:block}.entry small{color:var(--muted)}.entry button{padding:8px 11px;font-size:13px;flex-shrink:0}
.selected{border-color:var(--gold);background:#28243a}.hidden{display:none!important}.pill{font-size:11px;color:var(--gold);border:1px solid #705b36;border-radius:20px;padding:3px 7px}
.login{max-width:460px;margin:12vh auto}.foot{color:#8190a9;text-align:center;font-size:12px;margin-top:25px}
@media(max-width:650px){main{padding:16px 12px 40px}.grid{grid-template-columns:1fr}.top{align-items:flex-start}h1{font-size:21px}.panel{padding:14px}.entry{align-items:flex-start}.entry button{white-space:nowrap}}
</style></head><body><main>
<section id="login" class="panel login"><h1>DRAGON BOY H5</h1><div class="sub">Khu vực quản trị • Chỉ dành cho Admin</div>
<div class="field" style="margin-top:18px"><label>Khóa Admin</label><input id="key" type="password" autocomplete="current-password" placeholder="Nhập khóa Admin"></div>
<div class="actions"><button id="loginBtn">Đăng nhập Admin</button></div><div id="loginStatus" class="status"></div></section>
<section id="app" class="hidden">
<div class="top"><div><h1>DRAGON BOY H5 • ADMIN</h1><div class="sub">Quản lý nhân vật và cấp vật phẩm vào hành trang</div></div><button id="logout" class="secondary">Đăng xuất</button></div>
<div class="panel"><h2>1. Chọn nhân vật</h2><div class="grid"><div class="field"><label>Tên nhân vật hoặc ID</label><input id="playerQuery" placeholder="Nhập tên hoặc ID nhân vật"></div><div class="field" style="justify-content:end"><label>&nbsp;</label><button id="searchPlayers">Tìm nhân vật</button></div></div><div id="players" class="results"></div></div>
<div class="panel"><h2>2. Chọn vật phẩm</h2><div class="grid"><div class="field"><label>Tìm vật phẩm</label><input id="itemQuery" placeholder="Tên hoặc ID vật phẩm"></div><div class="field"><label>Loại</label><select id="itemType"><option value="">Tất cả vật phẩm</option><option value="item">Vật phẩm</option><option value="trangbi">Trang bị</option></select></div></div><div id="items" class="results"></div></div>
<div class="panel"><h2>3. Cấp vật phẩm</h2><div id="selection" class="sub">Chưa chọn nhân vật và vật phẩm.</div><div class="grid" style="margin-top:12px"><div class="field"><label>Số lượng</label><input id="quantity" type="number" min="1" max="999999" value="1"></div><div class="field" style="justify-content:end"><label>&nbsp;</label><button id="grant" disabled>Cấp vào hành trang</button></div></div><div id="result" class="status"></div></div>
<div class="panel"><h2>4. Cấp vàng</h2><div id="goldSelection" class="sub">Chưa chọn nhân vật.</div><div class="grid" style="margin-top:12px"><div class="field"><label>Số vàng muốn cộng</label><input id="goldAmount" type="number" min="1" max="9007199254740991" step="1" value="1000"></div><div class="field" style="justify-content:end"><label>&nbsp;</label><button id="grantGold" disabled>Cộng vàng</button></div></div><div id="goldResult" class="status"></div></div>
<div class="panel"><h2>5. Cấp ngọc xanh</h2><div id="gemSelection" class="sub">Chưa chọn nhân vật.</div><div class="grid" style="margin-top:12px"><div class="field"><label>Số ngọc xanh muốn cộng</label><input id="gemAmount" type="number" min="1" step="1" value="100"></div><div class="field" style="justify-content:end"><label>&nbsp;</label><button id="grantGem" disabled>Cộng ngọc xanh</button></div></div><div id="gemResult" class="status"></div></div>
<div class="panel"><h2>6. Sức mạnh tối đa cho ADMIN</h2><div id="powerSelection" class="sub">Chọn đúng nhân vật Ken2 ở mục 1.</div><div class="actions"><button id="maxPower" disabled>Nâng Ken2 lên FULL SỨC MẠNH</button></div><div id="powerResult" class="status"></div></div>
<div class="foot">Admin actions are recorded in server logs. Nhân vật phải đăng xuất trước khi cấp đồ.</div>
</section></main>
<script>
let adminKey='',selectedPlayer=null,selectedItem=null;
const $=id=>document.getElementById(id);
function encodeKey(v){const bytes=new TextEncoder().encode(v);let s='';bytes.forEach(x=>s+=String.fromCharCode(x));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function api(path,options={}){const r=await fetch(path,{...options,headers:{'x-admin-grant-key-b64':encodeKey(adminKey),'Content-Type':'application/json',...(options.headers||{})},cache:'no-store'});const raw=await r.text();let d;try{d=raw?JSON.parse(raw):{}}catch(_){if(r.ok&&String(options.method||'GET').toUpperCase()!=='GET')throw new Error('Máy chủ đã nhận yêu cầu nhưng phản hồi không đọc được. ĐỪNG bấm cấp lại ngay; hãy tìm lại nhân vật để kiểm tra số dư.');throw new Error('Máy chủ trả phản hồi không hợp lệ (HTTP '+r.status+').')}if(!r.ok||d.ok===false)throw new Error(d.error||('HTTP '+r.status));return d}
function updateSelection(){$('selection').textContent=(selectedPlayer?selectedPlayer.name+' (#'+selectedPlayer.id+')':'Chưa chọn nhân vật')+'  •  '+(selectedItem?selectedItem.name+' ['+selectedItem.id+']':'Chưa chọn vật phẩm');$('grant').disabled=!(selectedPlayer&&selectedItem)}
function updateGoldSelection(){$('goldSelection').textContent=selectedPlayer?'Nhân vật: '+selectedPlayer.name+' (#'+selectedPlayer.id+')':'Chưa chọn nhân vật.';$('grantGold').disabled=!selectedPlayer}
function updateGemSelection(){$('gemSelection').textContent=selectedPlayer?'Nhân vật: '+selectedPlayer.name+' (#'+selectedPlayer.id+')':'Chưa chọn nhân vật.';$('grantGem').disabled=!selectedPlayer}
$('loginBtn').onclick=async()=>{const k=$('key').value.trim();if(!k){$('loginStatus').textContent='Nhập khóa Admin trước.';return}adminKey=k;$('loginBtn').disabled=true;try{await api('/api/admin/items');$('login').classList.add('hidden');$('app').classList.remove('hidden');$('loginStatus').textContent='';loadItems()}catch(e){adminKey='';$('loginStatus').textContent=e.message}finally{$('loginBtn').disabled=false}};
$('logout').onclick=()=>{adminKey='';selectedPlayer=null;selectedItem=null;updateSelection();updateGoldSelection();updateGemSelection();updatePowerSelection();$('app').classList.add('hidden');$('login').classList.remove('hidden');$('key').value=''};
async function loadPlayers(){const q=$('playerQuery').value.trim();if(!q){$('players').textContent='Nhập tên hoặc ID nhân vật.';return}$('players').textContent='Đang tìm...';try{const d=await api('/api/admin/characters?q='+encodeURIComponent(q));$('players').replaceChildren();if(!d.characters.length){$('players').textContent='Không tìm thấy nhân vật.';return}d.characters.forEach(p=>{const el=document.createElement('div');el.className='entry'+(selectedPlayer&&selectedPlayer.id===p.id?' selected':'');const info=document.createElement('div');const strong=document.createElement('strong');strong.textContent=p.name+'  (#'+p.id+')';const small=document.createElement('small');small.textContent='Tài khoản: '+(p.username||p.uid)+' • Vàng: '+p.gold+' • Ngọc xanh: '+p.gem+' • Túi: '+p.inventoryCount+' món';info.append(strong,small);const b=document.createElement('button');b.textContent='Chọn';b.onclick=()=>{selectedPlayer=p;document.querySelectorAll('#players .entry').forEach(x=>x.classList.remove('selected'));el.classList.add('selected');updateSelection();updateGoldSelection();updateGemSelection();updatePowerSelection()};el.append(info,b);$('players').append(el)})}catch(e){$('players').textContent=e.message}}
async function loadItems(){const q=$('itemQuery').value.trim(),type=$('itemType').value;$('items').textContent='Đang tải...';try{const d=await api('/api/admin/items?q='+encodeURIComponent(q)+'&type='+encodeURIComponent(type));$('items').replaceChildren();if(!d.items.length){$('items').textContent='Không có vật phẩm phù hợp.';return}d.items.forEach(it=>{const el=document.createElement('div');el.className='entry'+(selectedItem&&String(selectedItem.id)===String(it.id)?' selected':'');const info=document.createElement('div');const strong=document.createElement('strong');strong.textContent=it.name+'  ['+it.id+']';const small=document.createElement('small');small.textContent=it.type==='trangbi'?'Trang bị • '+(it.type2||'')+' • '+(it.class||''):'Vật phẩm • '+(it.type2||'');info.append(strong,small);const b=document.createElement('button');b.textContent='Chọn';b.onclick=()=>{selectedItem=it;document.querySelectorAll('#items .entry').forEach(x=>x.classList.remove('selected'));el.classList.add('selected');updateSelection()};el.append(info,b);$('items').append(el)})}catch(e){$('items').textContent=e.message}}
$('searchPlayers').onclick=loadPlayers;$('playerQuery').addEventListener('keydown',e=>{if(e.key==='Enter')loadPlayers()});$('itemQuery').addEventListener('input',()=>{clearTimeout(window.itemTimer);window.itemTimer=setTimeout(loadItems,250)});$('itemType').onchange=loadItems;
$('grantGem').onclick=async()=>{const amount=Number($('gemAmount').value);if(!selectedPlayer){$('gemResult').textContent='Hãy chọn nhân vật trước.';return}if(!Number.isSafeInteger(amount)||amount<1){$('gemResult').textContent='Số ngọc phải là số nguyên dương.';return}if(!confirm('Cộng '+amount.toLocaleString('vi-VN')+' ngọc xanh cho '+selectedPlayer.name+'?'))return;$('grantGem').disabled=true;$('gemResult').textContent='Đang cộng ngọc xanh...';try{const d=await api('/api/admin/grant-gem',{method:'POST',body:JSON.stringify({characterId:selectedPlayer.id,amount})});$('gemResult').textContent='THÀNH CÔNG\nĐã cộng '+Number(d.added).toLocaleString('vi-VN')+' ngọc xanh. Tổng mới: '+Number(d.gem).toLocaleString('vi-VN');loadPlayers()}catch(e){$('gemResult').textContent=(e.message.includes('ĐỪNG bấm cấp lại')?'CHƯA XÁC NHẬN ĐƯỢC':'CHƯA CỘNG ĐƯỢC')+'\n'+e.message}finally{updateGemSelection()}};
$('grantGold').onclick=async()=>{const amount=Number($('goldAmount').value);if(!selectedPlayer){$('goldResult').textContent='Hãy chọn nhân vật trước.';return}if(!Number.isSafeInteger(amount)||amount<1){$('goldResult').textContent='Số vàng phải là số nguyên dương.';return}if(!confirm('Cộng '+amount.toLocaleString('vi-VN')+' vàng cho '+selectedPlayer.name+'?'))return;$('grantGold').disabled=true;$('goldResult').textContent='Đang cộng vàng...';try{const d=await api('/api/admin/grant-gold',{method:'POST',body:JSON.stringify({characterId:selectedPlayer.id,amount})});$('goldResult').textContent='THÀNH CÔNG\nĐã cộng '+Number(d.added).toLocaleString('vi-VN')+' vàng. Tổng mới: '+Number(d.gold).toLocaleString('vi-VN');loadPlayers()}catch(e){$('goldResult').textContent=(e.message.includes('ĐỪNG bấm cấp lại')?'CHƯA XÁC NHẬN ĐƯỢC':'CHƯA CỘNG ĐƯỢC')+'\n'+e.message}finally{updateGoldSelection()}};
function updatePowerSelection(){$('powerSelection').textContent=selectedPlayer?'Đã chọn: '+selectedPlayer.name+' (#'+selectedPlayer.id+') • Chỉ cho phép Ken2':'Chọn đúng nhân vật Ken2 ở mục 1.';$('maxPower').disabled=!(selectedPlayer&&String(selectedPlayer.name).trim().toLowerCase()==='ken2')}
$('maxPower').onclick=async()=>{if(!selectedPlayer||String(selectedPlayer.name).trim().toLowerCase()!=='ken2'){ $('powerResult').textContent='Chỉ áp dụng cho nhân vật Ken2.';return}if(!confirm('Nâng Ken2 lên FULL SỨC MẠNH? Nhân vật phải offline.'))return;$('maxPower').disabled=true;$('powerResult').textContent='Đang kiểm tra và nâng chỉ số...';try{const d=await api('/api/admin/max-power',{method:'POST',body:JSON.stringify({characterId:selectedPlayer.id})});$('powerResult').textContent='THÀNH CÔNG\n'+d.message+'\nSức mạnh: '+Number(d.sucmanh).toLocaleString('vi-VN')+' • HP: '+Number(d.hp).toLocaleString('vi-VN')+' • KI: '+Number(d.ki).toLocaleString('vi-VN')+' • Sức đánh: '+Number(d.sucdanh).toLocaleString('vi-VN');loadPlayers()}catch(e){$('powerResult').textContent='CHƯA NÂNG ĐƯỢC\n'+e.message}finally{updatePowerSelection()}};
$('grant').onclick=async()=>{const quantity=Number($('quantity').value);if(!Number.isInteger(quantity)||quantity<1||quantity>999999){$('result').textContent='Số lượng phải từ 1 đến 999999.';return}if(!confirm('Cấp '+quantity+' × '+selectedItem.name+' cho '+selectedPlayer.name+'?'))return;$('grant').disabled=true;$('result').textContent='Đang cấp vật phẩm...';try{const d=await api('/api/admin/grant-item',{method:'POST',body:JSON.stringify({characterId:selectedPlayer.id,itemId:selectedItem.id,quantity})});$('result').textContent='THÀNH CÔNG\n'+JSON.stringify(d,null,2);loadPlayers()}catch(e){$('result').textContent=(e.message.includes('ĐỪNG bấm cấp lại')?'CHƯA XÁC NHẬN ĐƯỢC':'CHƯA CẤP ĐƯỢC')+'\n'+e.message}finally{updateSelection()}};
</script></body></html>`;

module.exports = function(app) {
    app.get('/admin', (req, res) => res.set('Cache-Control', 'no-store').type('html').send(page));

    app.get('/api/admin/items', (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
        const type = String(req.query.type || '').trim();
        const allowed = ['item', 'trangbi'];
        if (type && !allowed.includes(type)) return sendError(res, 400, 'Loại vật phẩm không hợp lệ.');
        const result = items.filter(item => item && allowed.includes(item.type) && (!type || item.type === type) &&
            (!q || String(item.id).toLowerCase().includes(q) || String(item.name || '').toLowerCase().includes(q)))
            .slice(0, 150)
            .map(item => ({ id: item.id, name: item.name || ('Vật phẩm ' + item.id), type: item.type, type2: item.type2 || '', class: item.class || '', avatar: item.avatar || '' }));
        return res.json({ ok: true, items: result });
    });

    app.get('/api/admin/characters', async (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const q = String(req.query.q || '').trim().slice(0, 50);
        if (!q) return sendError(res, 400, 'Nhập tên hoặc ID nhân vật.');
        try {
            const rows = await query(
                'SELECT nv.id, nv.uid, nv.name, nv.info, nv.tien, nv.ruong, n.username FROM nhanvat nv LEFT JOIN nick n ON n.id = nv.uid WHERE nv.name LIKE ? OR CAST(nv.id AS CHAR) = ? OR n.username LIKE ? ORDER BY nv.id DESC LIMIT 40',
                ['%' + q.replace(/[\\%_]/g, '\\['%' + q.replace(/[\\%_]/g, '\\$&') + '%', q]') + '%', q, '%' + q.replace(/[\\%_]/g, '\\['%' + q.replace(/[\\%_]/g, '\\$&') + '%', q]') + '%']
            );
            const characters = rows.map(row => {
                const tien = parseJson(row.tien, {});
                const ruong = parseJson(row.ruong, {});
                return { id: Number(row.id), uid: row.uid, name: row.name || 'Chưa đặt tên', gold: Number(tien.vang) || 0, gem: Number(tien.zeni) || 0, inventoryCount: Array.isArray(ruong.item) ? ruong.item.filter(e => e.active === 'hanhtrang').length : 0 };
            });
            return res.json({ ok: true, characters });
        } catch (error) {
            console.error('Admin character search failed:', error && (error.code || error.message));
            return sendError(res, 500, 'Không tìm được nhân vật do lỗi máy chủ.');
        }
    });

    app.post('/api/admin/grant-item', async (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const characterId = Number(req.body && req.body.characterId);
        const itemId = String(req.body && req.body.itemId !== undefined ? req.body.itemId : '');
        const quantity = Number(req.body && req.body.quantity);
        if (!Number.isSafeInteger(characterId) || characterId <= 0) return sendError(res, 400, 'ID nhân vật không hợp lệ.');
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999999) return sendError(res, 400, 'Số lượng phải từ 1 đến 999999.');
        const baseItem = items.find(item => item && String(item.id) === itemId && ['item', 'trangbi'].includes(item.type));
        if (!baseItem) return sendError(res, 404, 'Không tìm thấy vật phẩm trong danh mục game.');
        try {
            const rows = await query('SELECT id, uid, name, ruong FROM nhanvat WHERE id = ? LIMIT 2', [characterId]);
            if (rows.length !== 1) return sendError(res, rows.length ? 409 : 404, 'Không tìm thấy duy nhất một nhân vật theo ID.');
            const row = rows[0];

            // Refuse to modify an online character: the game could overwrite database data from its Redis session.
            let onlineRaw;
            try { onlineRaw = await redis.client.get('users:' + row.id); }
            catch (_) { return sendError(res, 503, 'Không kiểm tra được trạng thái online; chưa thay đổi dữ liệu.'); }
            if (onlineRaw) return sendError(res, 409, 'Nhân vật đang online. Hãy đăng xuất hoàn toàn khỏi game rồi cấp lại.');

            const ruong = parseJson(row.ruong, null);
            if (!ruong || typeof ruong !== 'object' || !Array.isArray(ruong.item)) return sendError(res, 409, 'Dữ liệu túi đồ không hợp lệ; đã dừng để tránh làm hỏng nhân vật.');
            const existing = baseItem.type === 'item' ? ruong.item.find(entry => entry.item == baseItem.id && entry.active === 'hanhtrang') : null;
            const max = Number(baseItem.max) || 0;
            if (existing) {
                if (max > 0 && Number(existing.soluong || 0) + quantity > max) return sendError(res, 409, 'Số lượng vượt giới hạn tối đa của vật phẩm (' + max + ').');
                existing.soluong = (Number(existing.soluong) || 0) + quantity;
                existing.lastTime = Date.now();
            } else {
                const used = ruong.item.filter(entry => entry.active === 'hanhtrang').length;
                if (Number(ruong.slot) - used <= 0) return sendError(res, 409, 'Hành trang đã đầy; chưa cấp vật phẩm.');
                if (max > 0 && quantity > max) return sendError(res, 409, 'Số lượng vượt giới hạn tối đa của vật phẩm (' + max + ').');
                const instance = {
                    id: crypto.randomBytes(8).toString('hex'),
                    active: 'hanhtrang',
                    item: baseItem.id,
                    soluong: quantity,
                    lastTime: Date.now(),
                    khoa: Number(baseItem.khoa) || 0
                };
                if (baseItem.type === 'trangbi') {
                    instance.info = Object.assign({}, baseItem.info || {});
                    instance.level = Number(baseItem.level) || 0;
                    instance.sao = Number(baseItem.sao) || 0;
                    instance.saotrong = Number(baseItem.saotrong) || 0;
                }
                ruong.item.push(instance);
            }

            const result = await query('UPDATE nhanvat SET ruong = ? WHERE id = ?', [JSON.stringify(ruong), row.id]);
            if (!result || result.affectedRows !== 1) return sendError(res, 409, 'Không xác nhận được bản ghi đã cập nhật.');
            console.log('[ADMIN] grant-item', JSON.stringify({ admin: true, characterId: row.id, character: row.name, itemId: baseItem.id, itemName: baseItem.name, quantity, at: new Date().toISOString() }));
            return res.json({ ok: true, character: row.name, characterId: row.id, item: baseItem.name, itemId: baseItem.id, quantity, inventoryCount: ruong.item.filter(entry => entry.active === 'hanhtrang').length });
        } catch (error) {
            console.error('Admin grant item failed:', error && (error.code || error.message));
            return sendError(res, 500, 'Lỗi máy chủ; không thể xác nhận cấp vật phẩm.');
        }
    });
    app.post('/api/admin/grant-gem', async (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const characterId = Number(req.body && req.body.characterId), amount = Number(req.body && req.body.amount);
        if (!Number.isSafeInteger(characterId) || characterId <= 0) return sendError(res, 400, 'ID nhân vật không hợp lệ.');
        if (!Number.isSafeInteger(amount) || amount < 1) return sendError(res, 400, 'Số ngọc phải là số nguyên dương.');
        try {
            const rows = await query('SELECT id, uid, name, tien FROM nhanvat WHERE id = ? LIMIT 2', [characterId]);
            if (rows.length !== 1) return sendError(res, rows.length ? 409 : 404, 'Không tìm thấy duy nhất một nhân vật theo ID.');
            const row = rows[0]; let onlineRaw;
            try { onlineRaw = await redis.client.get('users:' + row.id); } catch (_) { return sendError(res, 503, 'Không kiểm tra được trạng thái online; chưa thay đổi dữ liệu.'); }
            if (onlineRaw) return sendError(res, 409, 'Nhân vật đang online. Hãy đăng xuất hoàn toàn khỏi game rồi cộng ngọc xanh.');
            const tien = parseJson(row.tien, null);
            if (!tien || typeof tien !== 'object' || Array.isArray(tien)) return sendError(res, 409, 'Dữ liệu tiền không hợp lệ; chưa thay đổi dữ liệu.');
            const current = Number(tien.zeni) || 0;
            if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(current + amount)) return sendError(res, 400, 'Số ngọc vượt giới hạn an toàn.');
            tien.zeni = current + amount;
            const result = await query('UPDATE nhanvat SET tien = ? WHERE id = ?', [JSON.stringify(tien), row.id]);
            if (!result || result.affectedRows !== 1) return sendError(res, 409, 'Không xác nhận được bản ghi đã cập nhật.');
            console.log('[ADMIN] grant-gem', JSON.stringify({characterId:row.id,character:row.name,added:amount,gem:tien.zeni,at:new Date().toISOString()}));
            return res.json({ok:true,character:row.name,characterId:row.id,added:amount,gem:tien.zeni});
        } catch (error) { console.error('Admin grant gem failed:', error && (error.code || error.message)); return sendError(res,500,'Lỗi máy chủ; không thể xác nhận cộng ngọc xanh.'); }
    });

    app.post('/api/admin/grant-gold', async (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const characterId = Number(req.body && req.body.characterId);
        const amount = Number(req.body && req.body.amount);
        if (!Number.isSafeInteger(characterId) || characterId <= 0) return sendError(res, 400, 'ID nhân vật không hợp lệ.');
        if (!Number.isSafeInteger(amount) || amount < 1) return sendError(res, 400, 'Số vàng phải là số nguyên dương.');
        try {
            const rows = await query('SELECT id, uid, name, tien FROM nhanvat WHERE id = ? LIMIT 2', [characterId]);
            if (rows.length !== 1) return sendError(res, rows.length ? 409 : 404, 'Không tìm thấy duy nhất một nhân vật theo ID.');
            const row = rows[0];
            let onlineRaw;
            try { onlineRaw = await redis.client.get('users:' + row.id); }
            catch (_) { return sendError(res, 503, 'Không kiểm tra được trạng thái online; chưa thay đổi dữ liệu.'); }
            if (onlineRaw) return sendError(res, 409, 'Nhân vật đang online. Hãy đăng xuất hoàn toàn khỏi game rồi cộng vàng.');
            const tien = parseJson(row.tien, null);
            if (!tien || typeof tien !== 'object' || Array.isArray(tien)) return sendError(res, 409, 'Dữ liệu tiền của nhân vật không hợp lệ; chưa thay đổi dữ liệu.');
            const current = Number(tien.vang) || 0;
            if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(current + amount)) return sendError(res, 400, 'Số vàng vượt giới hạn an toàn.');
            tien.vang = current + amount;
            const result = await query('UPDATE nhanvat SET tien = ? WHERE id = ?', [JSON.stringify(tien), row.id]);
            if (!result || result.affectedRows !== 1) return sendError(res, 409, 'Không xác nhận được dữ liệu vàng đã cập nhật.');
            console.log('[ADMIN] grant-gold', JSON.stringify({ admin: true, characterId: row.id, character: row.name, added: amount, gold: tien.vang, at: new Date().toISOString() }));
            return res.json({ ok: true, character: row.name, characterId: row.id, added: amount, gold: tien.vang });
        } catch (error) {
            console.error('Admin grant gold failed:', error && (error.code || error.message));
            return sendError(res, 500, 'Lỗi máy chủ; không thể xác nhận cộng vàng.');
        }
    });

    app.post('/api/admin/max-power', async (req, res) => {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        const characterId = Number(req.body && req.body.characterId);
        if (!Number.isSafeInteger(characterId) || characterId <= 0) return sendError(res, 400, 'ID nhân vật không hợp lệ.');
        try {
            const rows = await query('SELECT id, name, info FROM nhanvat WHERE id = ? LIMIT 2', [characterId]);
            if (rows.length !== 1) return sendError(res, rows.length ? 409 : 404, 'Không tìm thấy duy nhất một nhân vật.');
            const row = rows[0];
            if (String(row.name || '').trim().toLowerCase() !== 'ken2') return sendError(res, 403, 'Chỉ được nâng nhân vật ADMIN Ken2.');
            let onlineRaw;
            try { onlineRaw = await redis.client.get('users:' + row.id); }
            catch (_) { return sendError(res, 503, 'Không kiểm tra được trạng thái online; chưa thay đổi dữ liệu.'); }
            if (onlineRaw) return sendError(res, 409, 'Ken2 vẫn đang online. Thoát game hoàn toàn rồi thử lại.');
            const info = parseJson(row.info, null);
            if (!info || typeof info !== 'object' || Array.isArray(info)) return sendError(res, 409, 'Dữ liệu chỉ số không hợp lệ; chưa thay đổi dữ liệu.');
            info.coban = info.coban && typeof info.coban === 'object' ? info.coban : {};
            info.chiso = info.chiso && typeof info.chiso === 'object' ? info.chiso : {};
            const POWER = 1000000000000, STAT = 1000000000, ARMOR = 10000000, CRIT = 1000;
            info.coban.sucmanh = POWER;
            info.coban.tiemnang = POWER;
            info.coban.tiemnangFull = POWER;
            info.coban.tiemnangCong = 0;
            info.chiso.hpGoc = STAT;
            info.chiso.kiGoc = STAT;
            info.chiso.sucdanhGoc = STAT;
            info.chiso.giapGoc = ARMOR;
            info.chiso.chimangGoc = CRIT;
            info.chiso.hpFull = STAT;
            info.chiso.kiFull = STAT;
            info.chiso.hp = STAT;
            info.chiso.ki = STAT;
            const result = await query('UPDATE nhanvat SET info = ? WHERE id = ?', [JSON.stringify(info), row.id]);
            if (!result || result.affectedRows !== 1) return sendError(res, 409, 'Không xác nhận được dữ liệu sau cập nhật.');
            console.log('[ADMIN] max-power', JSON.stringify({characterId:row.id,character:row.name,sucmanh:POWER,hp:STAT,ki:STAT,sucdanh:STAT,at:new Date().toISOString()}));
            return res.json({ok:true,message:'Đã nâng chỉ số gốc và tiềm năng cho Ken2.',sucmanh:POWER,hp:STAT,ki:STAT,sucdanh:STAT,giap:ARMOR,chimang:CRIT});
        } catch (error) {
            console.error('Admin max-power failed:', error && (error.code || error.message));
            return sendError(res, 500, 'Lỗi máy chủ; chưa xác nhận được nâng sức mạnh.');
        }
    });


    // One-time recovery for the existing kanisawa account; never changes character data.
    app.get('/recover-kanisawa', function(req, res) {
        res.type('html').send(String.raw`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Khôi phục tài khoản</title><body style="font:16px system-ui;max-width:480px;margin:30px auto;padding:18px;background:#101522;color:#fff"><h2>Khôi phục kanisawa</h2><p>Chỉ đặt lại mật khẩu tài khoản kanisawa khi nhân vật Ken2 được liên kết chính xác. Không thay đổi dữ liệu nhân vật.</p><input id="key" type="password" placeholder="Khóa Admin" style="box-sizing:border-box;width:100%;padding:13px;margin:8px 0"><button id="go" style="padding:13px;width:100%">Khôi phục mật khẩu tạm</button><pre id="out" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><script>
function encodeKey(v){const bytes=new TextEncoder().encode(v);let s='';bytes.forEach(x=>s+=String.fromCharCode(x));return btoa(s).split('+').join('-').split('/').join('_').split('=').join('')}document.getElementById('go').onclick=async()=>{const b=document.getElementById('go'),o=document.getElementById('out');b.disabled=true;o.textContent='Đang kiểm tra tài khoản và nhân vật...';try{const key=document.getElementById('key').value.trim();const r=await fetch('/api/admin/recover-kanisawa',{method:'POST',headers:{'Content-Type':'application/json','x-admin-grant-key-b64':encodeKey(key)},body:'{}',cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||('HTTP '+r.status));o.textContent='KHÔI PHỤC THÀNH CÔNG\\nTài khoản: '+d.username+'\\nNhân vật: '+d.character+'\\nMật khẩu tạm: '+d.temporaryPassword+'\\n\\nHãy lưu mật khẩu này và đăng nhập ngay, sau đó đổi mật khẩu.'}catch(e){o.textContent='Chưa khôi phục: '+e.message}finally{b.disabled=false}};
</script></body></html>`);
    });
    app.post('/api/admin/recover-kanisawa', async function(req, res) {
        if (!authorized(req)) return sendError(res, 401, 'Khóa Admin không đúng.');
        try {
            // Resolve account and character together, ignoring accidental case/space differences.
            // Never reset unless exactly one row proves kanisawa is linked to Ken2.
            const matches = await query(
                'SELECT n.id AS accountId, n.username, c.id AS characterId, c.name AS characterName FROM nick n LEFT JOIN nhanvat c ON c.uid = n.id WHERE LOWER(TRIM(n.username)) = LOWER(?) OR LOWER(TRIM(c.name)) = LOWER(?) LIMIT 20',
                ['kanisawa', 'Ken2']
            );
            const accountRows = matches.filter(row => String(row.username || '').trim().toLowerCase() === 'kanisawa');
            const characterRows = matches.filter(row => String(row.characterName || '').trim().toLowerCase() === 'ken2');
            const exact = matches.filter(row =>
                String(row.username || '').trim().toLowerCase() === 'kanisawa' &&
                String(row.characterName || '').trim().toLowerCase() === 'ken2'
            );
            if (exact.length !== 1 || accountRows.length !== 1 || characterRows.length !== 1) {
                if (accountRows.length && !accountRows.some(row => String(row.characterName || '').trim().toLowerCase() === 'ken2')) {
                    const linked = accountRows.map(row => row.characterName || '(chưa có nhân vật)').join(', ');
                    return sendError(res, 409, 'Đã tìm thấy tài khoản kanisawa nhưng nhân vật liên kết hiện là: ' + linked + '. Chưa đổi mật khẩu để tránh nhầm dữ liệu.');
                }
                if (characterRows.length && !characterRows.some(row => String(row.username || '').trim().toLowerCase() === 'kanisawa')) {
                    const linked = characterRows.map(row => row.username || '(không có tài khoản)').join(', ');
                    return sendError(res, 409, 'Đã tìm thấy Ken2 nhưng nhân vật đang liên kết với tài khoản: ' + linked + '. Chưa đổi mật khẩu.');
                }
                return sendError(res, 409, 'Dữ liệu tài khoản/nhân vật chưa khớp duy nhất kanisawa ↔ Ken2. Chưa thay đổi mật khẩu; hãy dùng tìm kiếm Admin để xác minh.');
            }
            const character = { id: exact[0].characterId, uid: exact[0].accountId, name: exact[0].characterName };
            const account = { id: exact[0].accountId, username: exact[0].username };
            let onlineRaw;
            try { onlineRaw = await redis.client.get('users:' + character.id); }
            catch (_) { return sendError(res, 503, 'Không kiểm tra được trạng thái online; chưa thay đổi mật khẩu.'); }
            if (onlineRaw) return sendError(res, 409, 'Ken2 đang online. Hãy thoát game hoàn toàn rồi thử khôi phục lại.');
            const temporaryPassword = crypto.randomBytes(9).toString('hex');
            const passwordHash = crypto.createHash('md5').update(temporaryPassword, 'utf8').digest('hex');
            const result = await query('UPDATE nick SET password = ? WHERE id = ? AND username = ?', [passwordHash, account.id, 'kanisawa']);
            if (!result || result.affectedRows !== 1) return sendError(res, 409, 'Không xác nhận được đúng một tài khoản đã cập nhật.');
            console.log('[ADMIN] recover-login', JSON.stringify({username:'kanisawa',character:'Ken2',characterId:character.id,at:new Date().toISOString()}));
            return res.json({ok:true,username:'kanisawa',character:'Ken2',temporaryPassword});
        } catch (error) {
            console.error('Admin recover kanisawa failed:', error && (error.code || error.message));
            return sendError(res, 500, 'Lỗi máy chủ; chưa xác nhận được khôi phục mật khẩu.');
        }
    });

};
