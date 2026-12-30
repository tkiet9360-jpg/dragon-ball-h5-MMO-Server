let mysqli = require('../Model/mysqli');
let validator = require('validator');
let string = require('../Model/string');
let md5 = require('md5');

module.exports = function(res, io) {
    let params = res.req.query;
    let username = params.username;
    let password = params.password;

    if (!username || !password) return res.send({ status: false, msg: 'Vui lòng nhập tài khoản và mật khẩu' });
    username = validator.escape(username);
    password = validator.escape(password);

    if (!validator.isAlphanumeric(username)) return res.send({ status: false, msg: 'Tài khoản không hợp lệ' });
    if (!validator.isAlphanumeric(password)) return res.send({ status: false, msg: 'Mật khẩu không hợp lệ' });

    // Use parameterized queries and return a controlled response on database errors.
    mysqli.query(
        "SELECT * FROM `nick` WHERE `username` = ? AND `password` = ? LIMIT 1",
        [username, md5(password)],
        function(err, rows) {
            if (err) {
                console.error('HTTP login account query failed:', err.code || err.message);
                return res.status(503).send({ status: false, msg: 'Máy chủ đăng nhập đang bận. Hãy thử lại sau.' });
            }
            if (!rows || rows.length === 0) return res.send({ status: false, msg: 'Tài khoản hoặc mật khẩu không đúng' });

            mysqli.query(
                "SELECT * FROM `nhanvat` WHERE `uid` = ? LIMIT 1",
                [rows[0].id],
                function(err2, rows2) {
                    if (err2) {
                        console.error('HTTP login character query failed:', err2.code || err2.message);
                        return res.status(503).send({ status: false, msg: 'Không tải được nhân vật lúc này. Hãy thử lại sau.' });
                    }
                    if (!rows2 || rows2.length === 0) return res.send({ status: false, msg: 'Chưa tạo nhân vật.' });

                    let json = rows2[0];
                    let info;
                    try {
                        info = typeof json.info === 'string' ? JSON.parse(json.info) : json.info;
                        if (!info || typeof info !== 'object' || !info.coban) throw new Error('Invalid character info');
                    } catch (_) {
                        console.error('HTTP login character data invalid for character id:', json.id);
                        return res.status(500).send({ status: false, msg: 'Dữ liệu nhân vật bị lỗi định dạng. Hãy liên hệ quản trị viên.' });
                    }

                    return res.send({
                        status: true,
                        msg: 'Đăng nhập thành công',
                        data: { name: json.name, id: json.id, info: info.coban }
                    });
                }
            );
        }
    );
};
