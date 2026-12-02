var express = require('express');
var path = require('path');
var favicon = require('serve-favicon');
var logger = require('morgan');
var cookieParser = require('cookie-parser');
var bodyParser = require('body-parser');
const config = require('./config/index.json');
var cors = require('cors');


var multer = require('multer');
var jwt = require('jsonwebtoken');
var session = require('client-sessions');
helper = require('./helper.js');
var gaikan = require('gaikan');
var fs = require('fs');
var dotenv = require('dotenv').config();
const sassMiddleware = require('sass-middleware');
// Set views directory for gaikan
gaikan.options.rootDir = path.join(__dirname, 'views');
// Restricting template finding to views directory only
gaikan.options.directories = ['.'];

// Thumbnail alterant
gaikan.alterant.thumbnail = function(imgPath, type){
  if(typeof type == 'undefined'){
    type = 'thumb';
  }

  var indexOfDot = imgPath.lastIndexOf(".");
  if(indexOfDot <= 0) {
    return imgPath;
  }
  return (imgPath.substring(0, indexOfDot) + "_" + type + imgPath.substr(indexOfDot))
}

// h500 alterant
gaikan.alterant.h300 = function(imgPath, type){
  if(typeof type == 'undefined'){
    type = 'h300';
  }

  var indexOfDot = imgPath.lastIndexOf(".");
  if(indexOfDot <= 0) {
    return imgPath;
  }
  return (imgPath.substring(0, indexOfDot) + "_" + type + imgPath.substr(indexOfDot))
}

var app = express();


// view engine setup
app.set('views', path.join(__dirname, 'views'));
// Set Gaikan as the html view engine
app.engine('html', gaikan);




// app.engine('html', function (filePath, options, callback) { // define the template engine
//   fs.readFile(filePath, function (err, content) {
//     if (err) return callback(new Error(err));
//     // this is an extremely simple template engine
//     var rendered = gaikan.compileFromString(content.toString());
//     // console.log(rendered)
//     return callback(null, rendered.toString());
//   });
// });

// Set html as the main template engine
app.set('view engine', 'html');

app.use(function(req, res, next) {
  //use req.headers.origin to set a dynamic origin - respond with the correct allow-origin depending on the origin making the call
  //this is necessary for cross-domain cookies (which requires withCredentials, which in turn requires we not use * as the allowed origin)
  res.header("Access-Control-Allow-Origin", req.headers.origin);
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, x-api-key");
  res.header("Access-Control-Allow-Credentials", true);
  res.header("Cache-Control", "no-cache");
  next();
});

app.use('*',(req,res,next) =>{
  if (req.method == "OPTIONS") {
    res.status(200);
    res.send();
  }else{
    next();
  }
});

// uncomment after placing your favicon in /public
//app.use(favicon(path.join(__dirname, 'public', 'favicon.ico')));
app.use(logger('dev'));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: false }));

app.use(cookieParser());

var compression = require('compression');

app.use(compression({
  threshold: 0,
  filter: shouldCompress
}));

function shouldCompress(req, res) {
  
  if (req.headers['x-no-compression']) {
    // don't compress responses with this request header
    return false
  }
  return true;
  // fallback to standard filter function
  return compression.filter(req, res)
}

app.use(multer({
  dest: path.join(__dirname, "tmp/"),
   rename: function (fieldname, filename) {
    return filename.replace(/\W+/g, '-').toLowerCase() + Date.now()
  }
}).any());

app.use(sassMiddleware({
  src: path.join(__dirname, 'public'),
  dest: path.join(__dirname, 'public'),
  indentedSyntax: false,
  sourceMap: true
}));

app.use(cors());

app.use(express.static(path.join(__dirname, 'public')));
app.use('/bower', express.static(path.join(__dirname, 'bower_components')));

app.use(session({
  cookieName: 'session',
  secret: 'eg[isfd-8yF9-7w2315df{}+Ijsli;;to8#{*675%',
  duration: 30 * 60 * 1000,
  activeDuration: 5 * 60 * 1000,
  httpOnly: true,
  secure: true,
  ephemeral: true
}));

// Our authentication middleware
app.use(function(req, res, next){
  
  var token = req.body.token || req.query.token || req.cookies.token || false;
  if(!token){
    req.userinfo = {
      "isGuest": true,
      "isAdmin": false,
      "name": "Guest"
    };
    next();
  }else {
    try {
      token = jwt.verify(token, config.secret);
      req.userinfo = token;
      next();
    }catch(err){
      next(err);
    }
  }
});


app.use(async function(req, res, next){
  var Setting = helper.getModel("setting");
  var conds = {  _id: "611f71fb5c01168df0575a19"}
  var companySettings = await Setting.findById(conds);
  res.locals.companySettings = companySettings;
  var mongoose = require("mongoose");
  var Wishlist = helper.getModel("wishlist");
  if(req.userinfo.user){

    let userId = req.userinfo.user._id || false
    if(userId){
   

        var Cart = helper.getModel("cart");
        Cart.findOne({
            user_id: userId
        }, {}, async function(err, response) {
            if(err){
                res.locals.cart_count = 0
                res.locals.wishlistDataCount_count = 0;

                next();
            }else{
                if(response){
                   user_Id = mongoose.Types.ObjectId(req.userinfo.user._id);
                   let wishlListData = await Wishlist.find({user_id: user_Id});
                console.log("wishlistdata",wishlListData)
                  res.locals.cart_count=response.items.length;
                  res.locals.wishlistDataCount_count = wishlListData.length;

                  next()
                }else{
                  res.locals.cart_count = 0
                  res.locals.wishlistDataCount_count = 0;

                  next()
                }
            }
        })
    }
  }else{
    res.locals.cart_count = 0
    next()
  }
})

// Load our router ... this will be used to load all routes from specified dir, ie. routeDir (or <app-root>/routes in case none given)
// We can even set the default root by setting indexController property.
var router = require('./router')({
  indexController: "index"
});


var flash = require('connect-flash');

app.use(flash());

app.use(function(req, res, next){
    res.locals.success_messages = req.flash('success_messages') || false;
    res.locals.error_messages = req.flash('error_messages') || false;
    res.locals.path = req.path;
    next();
});


// All set....load routes
router.loadRoutes(app);


// catch 404 and forward to error handler
app.use(function(req, res, next) {
  var err = new Error('Not Found');
  err.status = 404;
  next(err);
});

// error handlers

// development error handler
// will print stacktrace
if (app.get('env') === 'development') {

  app.use(function(err, req, res, next) {
    console.log("error_message",err)
    res.status(err.status || 500);
    res.render('error', {
      message: err.message,
      error: err
    });
  });
}

// production error handler
// no stacktraces leaked to user
app.use(function(err, req, res, next) {
  res.status(err.status || 500);
  res.render('error', {
    message: err.message,
    error: {}
  });
});


module.exports = app;
