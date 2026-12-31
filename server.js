const express = require('express'); 
const app = express();

// keys for local use live in .env, which git ignores
try { process.loadEnvFile(__dirname + '/.env'); } catch (e) { if (e.code !== 'ENOENT') console.error('Could not read .env:', e.message); }
 
app.use(express.static('dist'));

// local only: the deploy publishes dist/ and nothing else
app.use('/resume-garage/api', require('./resume-garage/star-server'));
app.use('/resume-garage', express.static(__dirname + '/resume-garage'));

//make way for some custom css, js and images
app.use('/css', express.static(__dirname + '/project/css'));
app.use('/ts', express.static(__dirname + '/project/ts'));
app.use('/images', express.static(__dirname + '/project/images'));

var server = app.listen(process.env.PORT || 8081, function(){
    var port = server.address().port;
    console.log("Server started at http://localhost:%s", port);
});
