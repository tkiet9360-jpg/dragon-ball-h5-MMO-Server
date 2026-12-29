/* 
    @http api for server
*/
const con = require('../Model/mysqli.js');
let login = require('./login.js');
let grantKen1 = require('./admin-grant-ken1.js');
module.exports = function(app, io) {

    grantKen1(app);


    app.get('/api/login', function(req, res) {
        console.log(`# ${process.pid} - to HTTP `);
        login(res,io)
    });    


}