/* 
    @http api for server
*/
const con = require('../Model/mysqli.js');
let login = require('./login.js');
let grantKen1 = require('./admin-grant-ken1.js');
let adminPanel = require('./admin-panel.js');
module.exports = function(app, io) {

    app.use(require('express').json({ limit: '32kb' }));
    grantKen1(app);
    adminPanel(app);


    app.get('/api/login', function(req, res) {
        console.log(`# ${process.pid} - to HTTP `);
        login(res,io)
    });    


}