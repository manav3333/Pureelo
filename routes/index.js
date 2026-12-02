const { post } = require('request');

(function (){
    var express = require('express');
    var router = express.Router();
    var jwt = require('jsonwebtoken');
    const path = require('path');
    var nodemailer = require('nodemailer');
    var fs = require('fs');
    const gm = require("gm");
    const mongoose = require('mongoose');
    const config = require(path.dirname(require.main.filename) + path.sep + 'config' + path.sep + 'index.json');
    const mailer = require('../config/mailer.js');
    const secretKey = process.env.RECAPTCHA_KEY;

    // OTP model resolver: prefer helper.getModel('otp'), fallback to local require or mongoose registered model
    function getOtpModel() {
        try {
            if (typeof helper !== 'undefined' && helper && typeof helper.getModel === 'function') {
                return helper.getModel('otp');
            }
        } catch (e) {}

        try {
            // try to require local otp.js (created alongside user.js)
            return require('./otp');
        } catch (e) {}

        // final fallback to mongoose registered model
        return mongoose.models.otp || mongoose.model('otp');
    }

    /********* Move an Image *********/

    var moveFile = function(oldPath, newPath, callback){
    
        fs.rename(oldPath, newPath, function(err){
            if(err == 'EXDEV'){
                var readStream = fs.createReadStream(oldPath);
                var writeStream = fs.createWriteStream(newPath);

                readStream.on('error', callback);
                writeStream.on('error', callback);
                readStream.on('close', function () {
                    fs.unlink(oldPath, callback);
                });
                readStream.pipe(writeStream);
            }else{
                callback();
            }
        });

    };

    // Crop Image
    var cropImage = function(file, destFile, x, y, width, height, callback){
        if(typeof destFile == 'undefined' || !destFile){
            destFile = file;
        }

        gm(file).crop(width, height, x, y).write(destFile, callback);
    };

    // generate thumbnail callback
    var generateThumbnail = function(file, destFile, width, height, callback){
        if(typeof destFile == 'undefined' || !destFile){
            var path_info = path.parse(file);
            destFile = path.join(path_info.dir, path_info.name+"_thumb"+path_info.ext);
        }

        if((typeof width == 'undefined' || !width) && (typeof height == 'undefined' || !height)){
            width = height = 500;
        }

        gm(file).gravity("Center").resize(width, height, "^").crop(width, height).write(destFile, callback);
    };

    var generateThumbs = function (file, callback) {
        var path_info = path.parse(file);

        var destFileThumb = path.join(path_info.dir, path_info.name + "_thumb" + path_info.ext);
        var destFileH = path.join(path_info.dir, path_info.name + "_h500" + path_info.ext);
        var destFileH600 = path.join(path_info.dir, path_info.name + "_h600" + path_info.ext);
        var destFileH300 = path.join(path_info.dir, path_info.name + "_h300" + path_info.ext);

        generateThumbnail(file, destFileThumb, 500, 500, function () {
            generateThumbnail(file, destFileH, 0, 500, function () {
                generateThumbnail(file, destFileH300, 0, 300, function () {
                    generateThumbnail(file, destFileH600, 0, 600, callback);
                });
            });
        });
    };

    /*********************Upload Files**************************/
    
    _uploadFiles = function(req, baseFolder, imgPrefix, callback){

        var files = req.files;
        var total_files = files.length;

        var succeeded = [];
        var failed = [];

        var fields = {};
        var total_thumbs = 0;
        var thumbs_done = 0;
        console.log(total_files);
        const Thumbler = require('thumbler');
        for(var i=0; i<total_files; i++){
            (function(file,i){
                var imgExt = path.extname(file.originalname);
                var imgDest = imgPrefix + (new Date()).getTime() + "_" + (i+1) + imgExt;
                if(file.originalname.match(/\.(mp4|avi|mpeg|mov|mkv|webm)$/) || file.mimetype.startsWith('video/')){
                    var path_parts = path.parse(file.path);
                    console.log("PATH PARTS=====",file);
                    var vThumbTemp = path.join(path_parts.dir, path_parts.name + '_tmp.png');
                    var vThumbDest = imgPrefix + (new Date()).getTime() + "_" +(i+1)+ '_thumb.png';
                    var _uploadVideo = function(){
                        moveFile(file.path, path.join(baseFolder, imgDest), function(err){
                            if(err){
                                failed.push({error: err, filename: file.originalname});
                            }else{
                                succeeded.push(imgDest);
                                var fieldname = file.fieldname.replace(/\[\]$/, '');
                                if(typeof fields[fieldname] == 'undefined'){
                                    fields[fieldname] = [];
                                }
                                fields[fieldname].push(imgDest);
                                
                            }

                            if(succeeded.length + failed.length >= total_files && thumbs_done == total_thumbs){
                                callback(succeeded, failed, fields);
                            }
                        });
                    };
                    fields["video_thumbnails"] = [];
                    Thumbler({
                        type: 'video', 
                        input: file.path,
                        output: vThumbTemp, 
                        time: '00:00:2',
                        size: '150x150' // this optional if null will use the desimention of the video 
                    }, function(err, result){
                        if (err){
                            console.log("Err in video thumbnail", err);
                        }
                        else{
                            moveFile(result, path.join(baseFolder, vThumbDest), function(err){
                                if(err){
                                    fs.unlink(vThumbTemp);
                                    console.log("Error in uploading video thumbnail", err);
                                    _uploadVideo();
                                }else{
                                    fields["video_thumbnails"].push(vThumbDest);
                                    _uploadVideo();
                                }
                            });
                        }
                    });
                }
                else{
                    moveFile(file.path, path.join(baseFolder, imgDest), function(err){
                        if(err){
                            failed.push({error: err, filename: file.originalname});
                        }else{
                            succeeded.push(imgDest);

                            var fieldname = file.fieldname.replace(/\[\]$/, '');
                            if(file.mimetype.startsWith("image/")){
                                total_thumbs++;
                                if(typeof req.body["crop_"+fieldname] == 'object' && typeof req.body["crop_"+fieldname][i] != 'undefined'){
                                    var crop_data = JSON.parse(req.body["crop_"+fieldname][i]);

                                    cropImage(path.join(baseFolder, imgDest), false, crop_data.x, crop_data.y, crop_data.width, crop_data.height, function(){
                                        generateThumbs(path.join(baseFolder, imgDest), function(){
                                            thumbs_done++;
                                            if(succeeded.length + failed.length >= total_files && thumbs_done == total_thumbs){
                                                callback(succeeded, failed, fields);
                                            }
                                        });
                                    });
                                }
                                else if(typeof req.body["crop_"+fieldname] != 'undefined' && !Array.isArray(req.body["crop_"+fieldname])){

                                    var crop_data = JSON.parse(req.body["crop_"+fieldname]);

                                    cropImage(path.join(baseFolder, imgDest), false, crop_data.x, crop_data.y, crop_data.width, crop_data.height, function(){
                                        generateThumbs(path.join(baseFolder, imgDest), function(){
                                            thumbs_done++;
                                            if(succeeded.length + failed.length >= total_files && thumbs_done == total_thumbs){
                                                callback(succeeded, failed, fields);
                                            }
                                        });
                                    });
                                }
                                else {
                                    generateThumbs(path.join(baseFolder, imgDest), function(){
                                        thumbs_done++;
                                        if(succeeded.length + failed.length >= total_files && thumbs_done == total_thumbs){
                                            callback(succeeded, failed, fields);
                                        }
                                    });
                                }
                            }
                            if(typeof fields[fieldname] == 'undefined'){
                                fields[fieldname] = [];
                            }
                            fields[fieldname].push(imgDest);

                        }
                        if(succeeded.length + failed.length >= total_files && thumbs_done == total_thumbs){
                            callback(succeeded, failed, fields);
                        }
                    });
                }

            })(files[i],i)
        }
    }

    /******************Delete Files*********************/

    removeFiles = function(files, baseFolder){
        if(typeof baseFolder == 'undefined'){
            baseFolder = "./";
        }
        for(var i=0; i<files.length; i++){
            if(!files[i]) continue;
            (function(file){
                fs.access(path.join(baseFolder, file), fs.R_OK | fs.W_OK, function(err){
                    if(err){
                        console.log("Failed to remove file: "+path.join(baseFolder, file)+", either no such file or we don't have permissions to access it");
                    }else{
                        fs.unlink(path.join(baseFolder, file), function(err){
                            if(err){
                                console.log("Failed to remove file: "+path.join(baseFolder, file)+", either no such file or we don't have permissions to access it");
                            }else{
                                console.log("Removed file: "+file);
                            }
                        });
                    }
                });
            })(files[i]);
        }
    }

    makeMongooseErrorMsgArray = function(err){

        var msgArray = [];
        if (err.errors) { // validation errors
            var errArry = Object.keys(err.errors);
            if(errArry && errArry.length)
            {
                errArry.forEach(function (key, val) {
                    msgArray.push(err.errors[key].message);
                });
            }
        } else if (err.message){ // should be execution error without err.errors
            msgArray.push(err.message);
        } else {
            msgArray.push('Something went wrong, please try again: unknown error');
        }
        return msgArray;
    }

    /**
        @@ Group By Function
    **/
    Array.prototype.groupBy = function(prop) {
      return this.reduce(function(groups, item) {
        const val = item[prop]
        groups[val] = groups[val] || []
        groups[val].push(item)
        return groups
      }, {})
    }

    // Redirect to Login if root 
    router.get('/', async function(req, res, next) {

        var categoryName = req.query['q'];
        var searchKeyword = req.query['searchKeyword'];
        var User = helper.getModel("user");
        var Order = helper.getModel("order");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var conditions = { };

        // Recently Added
        var recentlyAdded = await ActivitySchedule.aggregate([

            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            { $unwind:"$user_data" },
            { $unwind:"$activity_category_data" },
        
            {
                $match: conditions
            },
        
            {
                $sort: { created_at: -1 }
            },
        
            {
                $group: {
                    _id: "$activity_category_data.name",
                    activities: {
                        $push: {
                            _id:"$_id",
                            activity_id:"$_id",
                            name: "$name",
                            short_name: "$short_name",
                            slug: "$slug",
                            image: "$image",
                            amount: "$amount",
                            activity_type: "$activity_type",
                            description: "$description",
                            schedule:"$schedule",
                            created_at:"$created_at",
                            start_date: "$start_date",
                            end_date: "$end_date",
                            user_id:"$user_id",
                            user_data:"$user_data",
                            activity_category_data: "$activity_category_data"
                        }
                    }
                }
            },
        
            {
                $project: {
                    _id: 0,
                    category_name: "$_id",
                    activities: { $slice: ["$activities", 8] }
                }
            },
        
            // ✅ THIS IS WHAT YOU NEED
            {
                $limit: 8
            }
        
        ]);
    
      
        // Popular Activities
        var ActivityView = helper.getModel("activity_view");
        var popularActivities = await ActivityView.aggregate([
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"userData",
                }
            },
            {
                $lookup:{
                    from:"activities",
                    localField:"activity_id",
                    foreignField:"_id",
                    as:"activityData",
                }
            },
            {
                $unwind:"$userData"
            },
            {
                $unwind:"$activityData"
            },
            
            {
                 $group : {
                    _id : "$activity_id",
                    name:{ $first:"$activityData.name" },
                    short_name:{ $first:"$activityData.short_name" },
                    slug:{ $first:"$activityData.slug" },
                    image:{ $first:"$activityData.image" },
                    amount:{ $first:"$activityData.amount" },
                    activity_type:{ $first:"$activityData.activity_type" },
                    city:{ $first:"$activityData.city" },
                    state:{ $first:"$activityData.state" },
                    location:{ $first:"$activityData.location" },
                    numberofrecords: { $sum: 1 }
                }
            },
            
            {
               $match: { "numberofrecords": { $gte: 2 } }
            },

            {
                $sort:{
                    "numberofrecords": -1
                }
            },

            { "$limit": 8 },

        ]);
        
        var startTime = new Date().getTime() + -24 * 60 * 60 * 1000;        
        var start = new Date();
        start.setHours(0);
        start.setMinutes(0);
        start.setSeconds(0);
        start.setMilliseconds(0);

        function makeSafeId(str) {
            return str
              .replace(/[^a-zA-Z0-9]+/g, '-')
              .replace(/^-|-$/g, '')
              .toLowerCase();
          }
          
          recentlyAdded = recentlyAdded.map(item => ({
            ...item,
            safe_id: makeSafeId(item.category_name)
        }));

      
            const getBestSellingProducts = await Order.aggregate([
              
              // optional: only count delivered orders
              {
                $match: { shipment_status: "pending" }
              },
          
              { $unwind: "$items" },
          
              {
                $group: {
                  _id: "$items.activityId",
                  totalSold: { $sum: "$items.quantity" },
                  totalRevenue: { $sum: "$items.total" }
                }
              },
          
              { $sort: { totalSold: -1 } },
          
              // 🔥 join with activity collection
              {
                $lookup: {
                  from: "activities", // collection name (IMPORTANT)
                  localField: "_id",
                  foreignField: "_id",
                  as: "activity"
                }
              },
          
              { $unwind: "$activity" },
          
              // 🎯 clean response (only needed fields)
              {
                $project: {
                  _id: 0,
                  activityId: "$_id",
                  totalSold: 1,
                  totalRevenue: 1,
          
                  // product data
                  name: "$activity.name",
                  short_name: "$activity.short_name",
                  slug: "$activity.slug",
                  amount: "$activity.amount",
                  image: "$activity.image",
                  category: "$activity.activity_category",
                  subcategory: "$activity.activity_subcategory",
                  rating: { $avg: "$activity.reviews.rating" }
                }
              },
          
              { $limit: 10 }
            ]);
          
          

console.log("getBestSellingProducts",getBestSellingProducts);
      
        res.render('index', {
            title: 'Punjab Trading Company',
            userinfo: req.userinfo,
            getBestSellingProducts:getBestSellingProducts,
            recentlyAdded: recentlyAdded,
            popularActivities: popularActivities,
            // upcomingActivities: groupedByTime,
            // upcomingActivitiesDate: Object.keys(groupedByTime),
            // allCategories: allCategories,
            adminBaseURL: config.ADMIN_BASE_URL,
            error: false
        });
    });

    
    var sortSubCategory = function(subCategoryData){
        subCategoryData.sort((a, b) => {
            let fa = a.name.toLowerCase(),
                fb = b.name.toLowerCase();

            if (fa < fb) {
                return -1;
            }
            if (fa > fb) {
                return 1;
            }
            return 0;
        });
    }

    router.get('/customer_register', function(req, res, next) {
        if(req.userinfo.user){
            return res.redirect('/');
        }
        res.render('customer/customer-registration', {
            title: 'Signup - Punjab Trading Company',
            userinfo: req.userinfo,
            error: false
        });
    });

    router.get('/host_register', function(req, res, next) {
        if(req.userinfo.user){
            return res.redirect('/');
        }
        res.render('vendor/host-registration', {
            title: 'Signup - Punjab Trading Company',
            userinfo: req.userinfo,
            error: false
        });
    });

    /**** 
        @@ Validate Email 
        @@ Check if already eists
    ***/

    router.post('/validateEmail', function(req, res, next) {
        if (!req.body) {
            res.json(false); //invalid post var
            res.end();
        }
        var email = req.body.email || "";
        var sameId = req.body.sameId || "";
        $model = helper.getModel(req.body.model);
        $model.findOne({
            email: email
        }, {"email": 1}, function(err, response) {
            if (response) {
                if (sameId && response._id == sameId) {
                    return res.json(true); //if we are updating data for same id
                }
                res.json(false); //already registered
            } else {

                res.json(true); //good to register
            }
        });
    });

    /**** 
        @@ Validate Email 
        @@ Check if already eists
    ***/

    router.post('/validateUsername', function(req, res, next) {
        if (!req.body) {
            res.json(false); //invalid post var
            res.end();
        }
        var username = req.body.username || "";
        var sameId = req.body.sameId || "";
        $model = helper.getModel(req.body.model);
        $model.findOne({
            username: username
        }, {"username": 1}, function(err, response) {
            if (response) {
                if (sameId && response._id == sameId) {
                    return res.json(true); //if we are updating data for same id
                }
                res.json(false); //already registered
            } else {
                res.json(true); //good to register
            }
        });
    });

    function normalizePhoneValue(phone, countryCode) {
        const rawPhone = (phone || '').trim();
        const selectedCountryCode = (countryCode || '').trim() || '+91';

        if (!rawPhone) {
            return '';
        }

        const digitsOnly = rawPhone.replace(/\D/g, '');
        if (!digitsOnly) {
            return '';
        }

        if (rawPhone.startsWith('+')) {
            return `+${digitsOnly}`;
        }

        const countryCodeDigits = selectedCountryCode.replace(/\D/g, '');
        if (!countryCodeDigits) {
            return `+${digitsOnly}`;
        }

        let nationalNumber = digitsOnly;
        if (countryCodeDigits === '91' && nationalNumber.startsWith('0')) {
            nationalNumber = nationalNumber.slice(1);
        }

        return `+${countryCodeDigits}${nationalNumber}`;
    }

    function formatPhoneForTwilio(phone, countryCode) {
        const normalizedPhone = normalizePhoneValue(phone, countryCode);
        if (!normalizedPhone) {
            return '';
        }

        return normalizedPhone.startsWith('+') ? normalizedPhone : `+${normalizedPhone.replace(/\D/g, '')}`;
    }

    function normalizeCustomerFields(reqBody) {
        const firstname = (reqBody.firstname || '').trim();
        const lastname = (reqBody.lastname || '').trim();
        const legacyName = (reqBody.name || '').trim();
        const phone = normalizePhoneValue(reqBody.phone, reqBody.country_code);
        const email = (reqBody.email || '').trim().toLowerCase();

        let parsedFirstname = firstname;
        let parsedLastname = lastname;

        if ((!parsedFirstname || !parsedLastname) && legacyName) {
            const legacyParts = legacyName.split(/\s+/).filter(Boolean);
            parsedFirstname = parsedFirstname || legacyParts[0] || '';
            parsedLastname = parsedLastname || legacyParts.slice(1).join(' ') || 'User';
        }

        if (!parsedFirstname) {
            return null;
        }

        if (!parsedLastname) {
            parsedLastname = 'User';
        }

        return {
            firstname: parsedFirstname,
            lastname: parsedLastname,
            email: email,
            phone: phone
        };
    }

    async function generateCustomerUsername(firstname, lastname, phone, User) {
        const phoneSuffix = phone.replace(/\D/g, '').slice(-4) || '0000';
        const baseUsername = `${firstname}${lastname}${phoneSuffix}`.toLowerCase().replace(/[^a-z0-9]/g, '');
        let username = baseUsername || `customer${phoneSuffix}`;
        let counter = 1;

        while (await User.findOne({ username: username })) {
            username = `${baseUsername}${counter}`;
            counter++;
        }

        return username;
    }

    var processCustomerForm = async function (req, res, next) {
        const action = (req.body && req.body.action || '').toLowerCase();
        const wantsJson = req.xhr || (req.headers.accept && req.headers.accept.indexOf('application/json') !== -1);

        if (!req.body) {
            if (wantsJson) {
                return res.json({ error: true, message: 'Please fill mendatory fields.' });
            }
            req.flash('error_messages', 'Please fill mendatory fields.');
            return res.redirect(req.originalUrl);
        }

        if (action === 'verify') {
            try {
                const userId = (req.body.userId || '').trim();
                const otp = (req.body.otp || '').trim();

                if (!userId || !otp) {
                    return res.json({ error: true, message: 'Missing OTP details.' });
                }

                const User = helper.getModel('user');
                const OTP = getOtpModel();
                const user = await User.findById(userId);
                if (!user) {
                    return res.json({ error: true, message: 'User not found.' });
                }

                const otpRecord = await OTP.findOne({ phone: user.phone, code: otp });
                if (!otpRecord) {
                    return res.json({ error: true, message: 'Invalid OTP. Please check and try again.' });
                }

                if (otpRecord.expireIn < new Date().getTime()) {
                    return res.json({ error: true, message: 'OTP has expired. Please request a new code.' });
                }

                user.phone_verified = true;
                user.updated_at = new Date();
                await user.save();
                await OTP.findOneAndRemove({ phone: user.phone });

                return res.json({
                    error: false,
                    message: 'Phone verified successfully.',
                    responseCode: 1,
                    redirect: '/thank-you/' + (user.username || '').toLowerCase(),
                    username: user.username
                });
            } catch (error) {
                return res.json({ error: true, message: 'Something went wrong: ' + error.message });
            }
        }

        if (action === 'resend') {
            try {
                const userId = (req.body.userId || '').trim();
                if (!userId) {
                    return res.json({ error: true, message: 'Missing user id.' });
                }

                const User = helper.getModel('user');
                const user = await User.findById(userId);
                if (!user) {
                    return res.json({ error: true, message: 'User not found.' });
                }

                const OTP = getOtpModel();
                const otpCode = helper.randomID(6);
                const expireTime = new Date().getTime() + (5 * 60 * 1000);

                await OTP.findOneAndUpdate(
                    { phone: user.phone },
                    { $set: { code: otpCode, expireIn: expireTime, type: 'phone', email: user.email } },
                    { upsert: true, new: true }
                );

                let smsSent = false;
                try {
                    const twilio = require('twilio');
                    const accountSid = process.env.TWILIO_ACCOUNT_SID;
                    const authToken = process.env.TWILIO_AUTH_TOKEN;
                    const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
                    if (accountSid && authToken && twilioPhoneNumber) {
                        const client = twilio(accountSid, authToken);
                        const formattedPhone = formatPhoneForTwilio(user.phone, '+91');
                        if (!formattedPhone) {
                            throw new Error('Phone number is missing.');
                        }
                        await client.messages.create({
                            body: `Your new verification code is: ${otpCode}. It expires in 5 minutes.`,
                            from: twilioPhoneNumber,
                            to: formattedPhone
                        });
                        smsSent = true;
                    }
                } catch (e) {
                    console.error('Resend OTP Twilio error:', e);
                }

                return res.json({ error: false, message: 'OTP resent successfully.', smsSent: smsSent });
            } catch (error) {
                return res.json({ error: true, message: 'Something went wrong: ' + error.message });
            }
        }

        const signupData = normalizeCustomerFields(req.body);

        if (!signupData || !signupData.email || !signupData.phone) {
            if (wantsJson) {
                return res.json({ error: true, message: 'Firstname, lastname, phone, and email are required.' });
            }
            req.flash('error_messages', 'Firstname, lastname, phone, and email are required.');
            return res.redirect('/customer_register');
        }

        const User = helper.getModel('user');
        const username = await generateCustomerUsername(signupData.firstname, signupData.lastname, signupData.phone, User);

        const existingPhone = await User.findOne({ phone: signupData.phone });
        if (existingPhone) {
            if (wantsJson) {
                return res.json({ error: true, message: 'This phone number is already registered. Please use a different phone number.' });
            }
            req.flash('error_messages', 'This phone number is already registered. Please use a different phone number.');
            return res.redirect('/customer_register');
        }

        const existingEmail = await User.findOne({ email: signupData.email });
        if (existingEmail) {
            if (wantsJson) {
                return res.json({ error: true, message: 'This email is already registered. Please use a different email.' });
            }
            req.flash('error_messages', 'This email is already registered. Please use a different email.');
            return res.redirect('/customer_register');
        }

        const tempPassword = helper.randomID(10);
        const posted_data = {
            firstname: signupData.firstname,
            lastname: signupData.lastname,
            name: `${signupData.firstname} ${signupData.lastname}`.trim(),
            username: username,
            phone: signupData.phone,
            email: signupData.email,
            user_type: 1,
            approved: true,
            newsletterSubscribed: true,
            status: true,
            phone_verified: false,
            signup_source: 'customer_register',
            password: helper.password(tempPassword),
            created_at: new Date(),
            updated_at: new Date()
        };

        const ClassType = helper.getModel("class_type");
        const allCategories = await ClassType.find({ status: true }).sort({ "name": 1 });
        posted_data.uInterests = allCategories.map(e => e._id);

        try {
            const newUser = new User(posted_data);
            const dbres = await newUser.save();

            const OTP = getOtpModel();
            const otpCode = helper.randomID(6);
            const expireTime = new Date().getTime() + (5 * 60 * 1000);
            await OTP.findOneAndUpdate(
                { phone: dbres.phone },
                { $set: { code: otpCode, expireIn: expireTime, type: 'phone', email: dbres.email } },
                { upsert: true, new: true }
            );

            let smsSent = false;
            try {
                const twilio = require('twilio');
                const accountSid = process.env.TWILIO_ACCOUNT_SID;
                const authToken = process.env.TWILIO_AUTH_TOKEN;
                const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
                if (accountSid && authToken && twilioPhoneNumber) {
                    const client = twilio(accountSid, authToken);
                    const formattedPhone = formatPhoneForTwilio(dbres.phone, '+91');
                    if (!formattedPhone) {
                        throw new Error('Phone number is missing.');
                    }
                    await client.messages.create({
                        body: `Your verification code is: ${otpCode}. It expires in 5 minutes.`,
                        from: twilioPhoneNumber,
                        to: formattedPhone
                    });
                    smsSent = true;
                } else {
                    console.warn('Twilio not configured. OTP generated but not sent via SMS.');
                }
            } catch (e) {
                console.error('Error sending OTP via Twilio:', e);
            }

            const userToken = {
                _id: dbres._id,
                firstname: dbres.firstname,
                lastname: dbres.lastname,
                name: dbres.name,
                email: dbres.email,
                status: dbres.status,
                username: dbres.username,
                user_type: dbres.user_type,
                is_featured: dbres.is_featured || false,
                organizationName: dbres.organizationName || ''
            };
            const caps = { user_type: dbres.user_type };
            const token = jwt.sign({ user: userToken, name: userToken.name, capabilities: caps }, config.secret);
            res.cookie('token', token);

            if (!wantsJson) {
                return res.redirect('/');
            }

            return res.json({
                error: false,
                message: 'Registration successful. OTP sent to phone.',
                responseCode: 1,
                redirect: '/',
                userId: dbres._id,
                phone: dbres.phone,
                username: dbres.username,
                smsSent: smsSent
            });
        } catch (error) {
            if (wantsJson) {
                return res.json({ error: true, message: 'Something went wrong, please try again: ' + error.message });
            }
            req.flash('error_messages', 'Something went wrong, please try again: ' + error.message);
            return res.redirect(req.originalUrl);
        }
    }

    /**
        @@ POST USER FORM
    **/

    router.post('/customer_register', processCustomerForm);

    // Verify OTP for customer registration
    router.post('/customer_register_verify_otp', async function(req, res) {
        try {
            if (!req.body) {
                return res.json({ error: true, message: 'Please provide OTP and user id.' });
            }

            const { userId, otp } = req.body;
            if (!userId || !otp) {
                return res.json({ error: true, message: 'Missing parameters.' });
            }

            const User = helper.getModel('user');
            const OTP = getOtpModel();
            const user = await User.findById(userId);
            if (!user) return res.json({ error: true, message: 'User not found.' });

            const otpRecord = await OTP.findOne({ phone: user.phone, code: String(otp) });
            if (!otpRecord) return res.json({ error: true, message: 'Invalid OTP. Please check and try again.' });
            if (otpRecord.expireIn < new Date().getTime()) return res.json({ error: true, message: 'OTP has expired. Please request a new code.' });

            user.phone_verified = true;
            user.updated_at = new Date();
            await user.save();
            await OTP.findOneAndRemove({ phone: user.phone });

            if (req.xhr || (req.headers.accept && req.headers.accept.indexOf('application/json') !== -1)) {
                return res.json({ error: false, message: 'Phone verified', responseCode: 1, redirect: '/thank-you/' + (user.username || '').toLowerCase(), username: user.username });
            }

            return res.redirect('/thank-you/' + (user.username || '').toLowerCase());
        } catch (error) {
            console.error('customer_register_verify_otp error:', error);
            return res.json({ error: true, message: 'Something went wrong: ' + error.message });
        }
    });

    // Resend OTP for a registered-but-unverified user
    router.post('/customer_register_resendotp', async function(req, res) {
        try {
            if (!req.body) return res.json({ error: true, message: 'Missing request body.' });
            const { userId } = req.body;
            if (!userId) return res.json({ error: true, message: 'Missing user id.' });

            const User = helper.getModel('user');
            const user = await User.findById(userId);
            if (!user) return res.json({ error: true, message: 'User not found.' });

            const OTP = getOtpModel();
            const otpCode = helper.randomID(6);
            const expireTime = new Date().getTime() + (5 * 60 * 1000);
            await OTP.findOneAndUpdate(
                { phone: user.phone },
                { $set: { code: otpCode, expireIn: expireTime, email: user.email, type: 'phone' } },
                { upsert: true, new: true }
            );

            let smsSent = false;
            try {
                const twilio = require('twilio');
                const accountSid = process.env.TWILIO_ACCOUNT_SID;
                const authToken = process.env.TWILIO_AUTH_TOKEN;
                const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
                if (accountSid && authToken && twilioPhoneNumber) {
                    const client = twilio(accountSid, authToken);
                    const formattedPhone = formatPhoneForTwilio(user.phone, '+91');
                    if (!formattedPhone) {
                        throw new Error('Phone number is missing.');
                    }
                    await client.messages.create({
                        body: `Your verification code is: ${otpCode}. It expires in 5 minutes.`,
                        from: twilioPhoneNumber,
                        to: formattedPhone
                    });
                    smsSent = true;
                } else {
                    console.warn('Twilio not configured; OTP generated but not sent.');
                }
            } catch (e) {
                console.error('Resend OTP Twilio error:', e);
            }

            return res.json({ error: false, message: 'OTP resent', smsSent });
        } catch (error) {
            console.error('customer_register_resendotp error:', error);
            return res.json({ error: true, message: 'Something went wrong: ' + error.message });
        }
    });

    function processEventHostForm(req, res, next) {

        if (!req.body) {
            req.flash('error_messages', 'Please fill mendatory fields.');
            res.redirect(req.originalUrl);
        }
        var posted_data = {};
        posted_data.firstname = req.body.firstname;
        posted_data.lastname = req.body.lastname;
        posted_data.name = posted_data.firstname + " "+posted_data.lastname;
        posted_data.username = req.body.username.toLowerCase();
        posted_data.organizationName = req.body.organizationName;
        posted_data.phone = req.body.phone;
        posted_data.user_type = 2; // Host
        posted_data.newsletterSubscribed = true;
        posted_data.email = req.body.email.toLowerCase();

        // Provide by default TRY-ESSENTIAL Plan to Host 
        posted_data.subscriptionPlanName = "HOSTS ESSENTIALS PLAN";
        posted_data.subscriptionPlanPrice = "0.00";
        posted_data.subscriptionPlanId = "TRY-ESSENTIALS"; // Free Plan
        posted_data.subscriptionPlanStatus = 1; // Status Active

        var _saveEventHost = function() {
            var User = helper.getModel('user');
            posted_data.password = helper.password(req.body.password);
            var newUser = new User(posted_data);
            newUser.save(function(err, dbres) {
                if (err) {
                    req.flash('error_messages', 'Something went wrong, please try again: ' + err);
                    res.redirect(req.originalUrl);

                } else {
                    var userData = { _id: dbres._id, firstname: dbres.firstname, lastname: dbres.lastname, name: dbres.name,  email: dbres.email, status: dbres.status, username: dbres.username, user_type: dbres.user_type, is_featured: dbres.is_featured, organizationName: dbres.organizationName };

                    var caps = {  };

                    var token = jwt.sign({ user: userData, name: userData.name, capabilities: caps }, config.secret);
                    
                    // sets a cookie with the user's info
                    res.cookie('token', token);
                    // sets a session with the user's info
                    // return the information including token as JSON
                    // res.redirect('/thank-you/'+dbres.username.toLowerCase());
                    res.redirect('/host/dashboard');
                    return;
                }
            });
        }

        if(!posted_data.username){
            req.flash('error_messages', 'Username is required');
            res.redirect(req.originalUrl);
        }else{
            var request = require('request');

            if(req.body['g-recaptcha-response'] === undefined || req.body['g-recaptcha-response'] === '' || req.body['g-recaptcha-response'] === null)
            {
                req.flash("error_messages", 'Recaptcha Error');
                return res.redirect('/host_register');
            }
            
            var verificationURL = "https://www.google.com/recaptcha/api/siteverify?secret=" + secretKey + "&response=" + req.body['g-recaptcha-response'] + "&remoteip=" + req.connection.remoteAddress;

            request(verificationURL,async function(error,response,captchaResponse) {
                captchaResponse = JSON.parse(captchaResponse);
                console.log("Host Registration captchaResponse === ", captchaResponse)
                if((captchaResponse.success !== undefined && !captchaResponse.success) || captchaResponse.score<=0.5 || captchaResponse.action!='create_comment' ) {
                    req.flash("error_messages", 'Failed captcha verification');
                    return res.redirect('/host_register');
                }
                _saveEventHost();
            })
        }
    }


    router.get('/thank-you/:username', function(req, res, next) {
        if(req.userinfo.user){
            return res.redirect('/');
        }
        if(!req.params.username){
            return res.redirect('/');
        }
        var User = helper.getModel("user");
        User
        .findOne({
            username: req.params.username,
        }, function (err, user) {
            if (err) {
                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else if(!user){
                req.flash("error_messages", "You are not authorized to access this URL");
                return res.redirect("/");
            } else {
                res.render('common/thankyou', {
                    title: 'The Punjab Trading Company Thank You',
                    userinfo: req.userinfo,
                    userProfile: user,
                    error: false
                });
            }
        });
    });


    /**
        @@ POST Host FORM
    **/

    router.post('/host_register', processEventHostForm);

    /**
        @@ Customer Login
    **/
    
    router.get('/login', function(req, res, next) {
        if(req.userinfo.user){
            return res.redirect('/');
        }
        var redirect_url = req.query.ref || "";
        req.session.reset();
        res.render('customer/customer-login', {
            title: 'Login - Punjab Trading Company',
            userinfo: req.userinfo,
            error: false,
            remember_username:req.cookies.remember_username || "",
            remember_password:req.cookies.remember_password || "",
            remember_me:req.cookies.remember_me || "",
            redirect_url: redirect_url
        });
    });


    router.get('/admin/user_login/', function(req, res, next) {
        if(req.query.token){
            try {
                var userToken = req.query.token;
                res.cookie('token', userToken);
                var userdetail = jwt.verify(userToken, config.secret);
                if(userdetail.user.user_type==1)
                    return res.redirect('/customer/dashboard');
                else
                    return res.redirect('/host/dashboard');
            }catch(err){
              res.render('error', {
                title: 'Punjab Trading Company Error',
                error: true
            });
            }
        }else{
            res.render('error', {
                title: 'Punjab Trading Company Error',
                error: true
            });
        }
    });


    /**
        @@ POST REQUEST
        @@ LOGIN REQUEST
    **/

    router.post('/customer_login', async function(req, res, next) {

        if(!req.body){
            res.json({
                error: true,
                message: 'Required form fields are missing',
                responseCode: 0
            });
            res.end();
            return;
        }

        var request = require('request');
        var ActivitySchedule = helper.getModel("activity");
        var User = helper.getModel('user');
        var usernameInput = req.body.username || "";
        var passInput = req.body.password || "";
        var redirect_url = req.body.redirect_url || "";
        var action = (req.body.action || '').toLowerCase();

        if (!action && (req.body.phone || req.body.country_code)) {
            action = 'send_otp';
        }

        if (!action && req.body.userId && req.body.otp) {
            action = 'verify_otp';
        }

        async function createLoginResponse(user) {
            var activityDetail = await ActivitySchedule.findOne({slug: redirect_url});
            var userData = {
                _id: user._id,
                firstname: user.firstname,
                lastname: user.lastname,
                name: user.name,
                email: user.email,
                status: user.status,
                username: user.username,
                user_type: user.user_type,
                is_featured: user.is_featured,
                organizationName: user.organizationName
            };

            var caps = { user_type: user.user_type };
            var token = jwt.sign({ user: userData, name: userData.name, capabilities: caps }, config.secret);

            var addressFilled = true;
            if(!user.address || !user.city || !user.state || !user.zip ){
                addressFilled = false;
            }

            res.cookie('token', token);

            if(activityDetail){
                var cartSubmitedData = { activity_id: activityDetail._id, host_id: activityDetail.user_id, quantity: 1, howItWorks: "add_to_cart" }
                await _updateBookableActivityIntoCart(ActivitySchedule, cartSubmitedData, userData._id);
            }

            res.json({
                success: true,
                message: 'Login Success',
                token: token,
                user_type: userData.user_type,
                responseCode: 1,
                addressFilled: addressFilled
            });
            res.end();
        }

        if (action === 'send_otp') {
            var phoneInput = normalizePhoneValue(req.body.phone, req.body.country_code);

            if (!phoneInput) {
                res.json({
                    error: true,
                    message: 'Please enter your phone number',
                    responseCode: 0
                });
                res.end();
                return;
            }

            var otpUser = await User.findOne({ phone: phoneInput, status: true });
            if (!otpUser) {
                res.json({
                    error: true,
                    message: 'User is not registered.',
                    responseCode: 0
                });
                res.end();
                return;
            }

            try {
                var OTP = getOtpModel();
                var otpCode = helper.randomID(6);
                var expireTime = new Date().getTime() + (5 * 60 * 1000);
                
                await OTP.findOneAndUpdate(
                    { phone: phoneInput },
                    { $set: { code: otpCode, expireIn: expireTime, type: 'phone', email: otpUser.email } },
                    { upsert: true, new: true }
                );

                var smsSent = false;
                var smsError = null;

                try {
                    var twilio = require('twilio');
                    var accountSid = process.env.TWILIO_ACCOUNT_SID;
                    var authToken = process.env.TWILIO_AUTH_TOKEN;
                    var twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
                    
                    if (!accountSid || !authToken || !twilioPhoneNumber) {
                        smsError = 'SMS service is not configured. Please contact support.';
                        console.error('Twilio credentials missing');
                    } else {
                        var client = twilio(accountSid, authToken);
                        var formattedPhone = formatPhoneForTwilio(otpUser.phone, '+91');
                        
                        if (!formattedPhone) {
                            smsError = 'Invalid phone number format.';
                            console.error('Phone formatting error for:', otpUser.phone);
                        } else {
                            await client.messages.create({
                                body: `Your verification code is: ${otpCode}. It expires in 5 minutes.`,
                                from: twilioPhoneNumber,
                                to: formattedPhone
                            });
                            smsSent = true;
                        }
                    }
                } catch (smsErr) {
                    smsError = 'Failed to send OTP via SMS. Please try again.';
                    console.error('Twilio SMS Error:', smsErr.message || smsErr);
                }

                if (!smsSent) {
                    res.json({
                        error: true,
                        message: smsError || 'Unable to send OTP. Please try again.',
                        responseCode: 0
                    });
                    res.end();
                    return;
                }

                res.json({
                    error: false,
                    message: 'OTP sent successfully to ' + phoneInput + '.',
                    responseCode: 1,
                    userId: otpUser._id,
                    phone: otpUser.phone,
                    smsSent: smsSent
                });
                res.end();
                return;

            } catch (error) {
                console.error('OTP generation/storage error:', error.message || error);
                res.json({
                    error: true,
                    message: 'Failed to process OTP request. Please try again.',
                    responseCode: 0
                });
                res.end();
                return;
            }
        }

        if (action === 'verify_otp') {
            var userId = (req.body.userId || '').trim();
            var otp = (req.body.otp || '').trim();

            if (!userId || !otp) {
                res.json({
                    error: true,
                    message: 'Please enter the OTP sent to your phone.',
                    responseCode: 0
                });
                res.end();
                return;
            }

            var otpUser = await User.findById(userId);
            if (!otpUser) {
                res.json({
                    error: true,
                    message: 'User not found.',
                    responseCode: 0
                });
                res.end();
                return;
            }

            var OTP = getOtpModel();
            var otpRecord = await OTP.findOne({ phone: otpUser.phone, code: otp });
            if (!otpRecord) {
                res.json({
                    error: true,
                    message: 'Invalid OTP. Please check and try again.',
                    responseCode: 0
                });
                res.end();
                return;
            }

            if (otpRecord.expireIn < new Date().getTime()) {
                res.json({
                    error: true,
                    message: 'OTP has expired. Please request a new code.',
                    responseCode: 0
                });
                res.end();
                return;
            }

            otpUser.phone_verified = true;
            otpUser.updated_at = new Date();
            otpUser.last_login = new Date();
            await otpUser.save();
            await OTP.findOneAndRemove({ phone: otpUser.phone });
            await createLoginResponse(otpUser);
            return;
        }

        // If no valid action detected, return error
        res.json({
            error: true,
            message: 'Phone OTP is required for customer login. Please enter your phone number and country code.',
            responseCode: 0
        });
        res.end();
            
    })


    /**
        @@ User Login From Admin
        @@ input@Email
    **/

    router.post('/userLoginFromAdmin', function(req, res, next) {

        if(!req.body){
            res.json({
                error: true,
                message: 'Required form fields are missing',
                responseCode: 0
            });
            res.end();
        }

        var usernameInput = req.body.loginUserEmail || "";

        if(!usernameInput){
            res.json({
                error: true,
                message: 'Your email is missing',
                responseCode: 0
                
            });
            res.end();
            return;
        }

        // login functionality starts here.

        var User=helper.getModel('user');

        User.findOneAndUpdate({
                $or: [
                    { username: usernameInput.toLowerCase() }, 
                    { email: usernameInput.toLowerCase() } 
                ], 
                // password: helper.password(passInput),
                status:true 
            },{ $set:{last_login: (new Date())} },{ new: true } ,function(err, user){
            if (err) {
                res.json({
                    error: true,
                    message: "Something went wrong, please try again: "+err,
                    responseCode: 0
                });
                res.end();
                return;
            }
            if(user){
                // If Account not approved.
                if(!user.approved){
                    res.json({
                        error: true,
                        message: "User account unfortunately was not approved. Please approve this user.",
                        responseCode: 0
                    });
                    res.end();
                    return;
                }
                console.log("EMAIL MATCHED === ");
                var userData = { _id: user._id, firstname: user.firstname, lastname: user.lastname, name: user.name,  email: user.email, status: user.status, username: user.username, user_type: user.user_type, is_featured: user.is_featured, organizationName: user.organizationName };

                var caps = { user_type: user.user_type };

                var token = jwt.sign({ user: userData, name: userData.name, capabilities: caps }, config.secret);
                
                res.json({
                    success: true,
                    message: 'Login Success',
                    token: token,
                    user_type: userData.user_type,
                    responseCode: 1
                });
                res.end();
                return;
                                
            }else {
                console.log("EMAIL DOESN'T EXIST === ");
                // Wrong information
                res.json({
                    error: true,
                    message: "You are not registered with us. Please signup as Customer.",
                    responseCode: 0
                });

                res.end();
                return;
            }
        })
    })


    function processCheckoutCustomerForm(req, res, next) {

        if (!req.body) {
            req.flash('error_messages', 'Please fill mendatory fields.');
            res.redirect(req.originalUrl);
        }
        var posted_data = {};
        posted_data.firstname = req.body.firstname;
        posted_data.lastname = req.body.lastname;
        posted_data.username = req.body.username.toLowerCase();
        posted_data.name = posted_data.firstname + " "+posted_data.lastname;
        posted_data.user_type = 1; // Customer
        posted_data.approved = true;
        posted_data.newsletterSubscribed = true;
        posted_data.email = req.body.email.toLowerCase();
        posted_data.country = req.body.country;
        posted_data.address = req.body.address;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        var checkoutReturnURL = req.body.checkout_url || "";

        var _saveCustomer = function() {

            var ClassType = helper.getModel("class_type");
            ClassType.find({status: true}).sort({"name":1}).exec(function(err, allCategories){
                var uInterests = allCategories.map(e => {
                    return e._id;
                });
                posted_data.uInterests = uInterests;
                var User = helper.getModel('user');
                posted_data.password = helper.password(req.body.password);
                var newUser = new User(posted_data);
                newUser.save(function(err, dbres) {
                    if (err) {
                        req.flash('error_messages', 'Something went wrong, please try again: ' + err);
                        res.redirect(req.originalUrl);

                    } else {

                        var EmailTemplate = helper.getModel("email-template");
                        EmailTemplate.findOne({"name" : "welcome_customer_email"}).exec(function(emailError, emailResponse){
                            if(emailError){
                                console.error("Customer Registered mail error == ", emailError)
                                res.render('error', {
                                    title: 'Mail Error',
                                    userinfo: req.userinfo,
                                });
                               return;
                            }

                            // var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'welcome_customer_email.html'));
                            var html_content = emailResponse.emailTemplate;
                            // Send EMAIL
                            var mailOptions = {
                                from: '"Punjab Trading Company" <punjabtradco1999@gmail.com>',
                                to: dbres.email,
                                subject: "💥 You're in! Welcome to Punjab Trading Company 💥 ",
                                text: 'Welcome to Punjab Trading Company',
                                html: html_content // html body
                            };

                            mailer.sendMail(mailOptions, function(error, info){
                                // send mail with defined transport object
                                if(checkoutReturnURL){
                                    var userData = { _id: dbres._id, firstname: dbres.firstname, lastname: dbres.lastname, name: dbres.name,  email: dbres.email, status: dbres.status, username: dbres.username, user_type: dbres.user_type, is_featured: dbres.is_featured, organizationName: dbres.organizationName };
                                    var caps = { user_type: dbres.user_type };
                                    var token = jwt.sign({ user: userData, name: userData.name, capabilities: caps }, config.secret);
                                    // sets a cookie with the user's info
                                    res.cookie('token', token);
                                    res.redirect(checkoutReturnURL);
                                    return;
                                }else{
                                    res.redirect('/customer/dashboard');
                                    return;
                                }
                            });

                        })
                    }
                });

            });
        }

        if(!posted_data.username){
            req.flash('error_messages', 'Username is required');
            res.redirect(req.originalUrl);
        }else{
            _saveCustomer();

            // var request = require('request');

            // if(req.body['g-recaptcha-response'] === undefined || req.body['g-recaptcha-response'] === '' || req.body['g-recaptcha-response'] === null)
            // {
            //     req.flash("error_messages", 'Recaptcha Error');
            //     return res.redirect('/customer_register');
            // }
             
            // var verificationURL = "https://www.google.com/recaptcha/api/siteverify?secret=" + secretKey + "&response=" + req.body['g-recaptcha-response'] + "&remoteip=" + req.connection.remoteAddress;

            // request(verificationURL,async function(error,response,captchaResponse) {
            //     captchaResponse = JSON.parse(captchaResponse);
            //     console.log("Customer Registration captchaResponse === ", captchaResponse)
            //     if((captchaResponse.success !== undefined && !captchaResponse.success) || captchaResponse.score<=0.5 || captchaResponse.action!='create_comment' ) {
            //         req.flash("error_messages", 'Failed captcha verification');
            //         return res.redirect('/customer_register');
            //     }
            //     _saveCustomer();
            // })
        }
    }

    /**
        @@ POST USER FORM
    **/

    router.post('/checkout_customer_register', processCheckoutCustomerForm);

    /**
        @@ Update Customer Address
    **/
    router.post('/updateCustomerAddress', async function(req, res, next) {
        var User = helper.getModel("user");
        var posted_data = {};
        posted_data.country = req.body.updatecountry;
        posted_data.address = req.body.updateaddress;
        posted_data.city = req.body.updatecity;
        posted_data.state = req.body.updatestate;
        posted_data.zip = req.body.updatezip;
        var user_id = req.body.customer_id || 0;
        if(posted_data.address && posted_data.city && posted_data.state && posted_data.zip) {
            // Save Coordinates
            const NodeGeocoder = require('node-geocoder');
     
            const options = {
              provider: 'google',
             
              // Optional depending on the providers
              apiKey: 'AIzaSyDfeaUl6u3lXTtcxDJ6dGWMsV1Y6B6Kbi8', // for Mapquest, OpenCage, Google Premier
              formatter: null // 'gpx', 'string', ...
            };
             
            const geocoder = NodeGeocoder(options);
            var address = posted_data.address.replace(/ /g,"+");
            var city = posted_data.city.replace(/ /g,"+");
            var state = posted_data.state.replace(/ /g,"+");
            var zip = posted_data.zip.replace(/ /g,"+");
            // Using callback
            const result = await geocoder.geocode(address+"+"+city+"+"+state+"+"+zip);

            if(result && result.length){
                posted_data.latitude = result[0].latitude
                posted_data.longitude = result[0].longitude
            }else{
                res.status(400).json({
                    type: "error",
                    mgs: "Please enter a valid address",
                    responseCode: 0
                })
                return res.end();
            }
        }
        var _updateUserProfile = function () {
            if (!user_id) {
                console.log("user_id", posted_data);
                res.status(400).json({
                    type: "error",
                    mgs: "User id is missing",
                    responseCode: 0
                })
                return res.end();
            }
            else {
                // Update case...
                User
                .findOne({_id: user_id, status: true})
                .exec(function (err, userInfo) {
                    if (err) {
                        req.flash("error_messages", makeMongooseErrorMsgArray(err));
                        return res.redirect(req.header("Referer"));
                    } else {
                        console.log("userInfo", posted_data);
                        userInfo = Object.assign(userInfo, posted_data);

                        userInfo.save(function (errors, dbres) {
                            if (errors) {
                                res.status(400).json({
                                    type: "error",
                                    mgs: "User id is missing",
                                    responseCode: 0
                                })
                                return res.end();
                            } else {
                                res.status(200).json({
                                    type: "success",
                                    mgs: "Updated Successfully",
                                    responseCode: 1
                                })
                                return res.end();
                            }
                        });
                    }
                });
            }
        }

        _updateUserProfile();
    })


    // User Logout
    router.get('/logout', function(req, res, next) {
        res.clearCookie('token');
        req.session.reset();
        return res.redirect('/login');
    })

    /**
        @@ REST Api call
        @@ input firstname, lastname, email
    **/
    __mailChimpRequestPromise = function(data, callback) {

        var Mailchimp = require('mailchimp-api-v3');

        var mailchimp = new Mailchimp(config.MAILCHIMP_API_KEY);

        //Subscribe new email to list with proper merge fields
        const list_id = config.MAILCHIMP_UNIQUE_LIST_ID
        mailchimp.post('/lists/' + list_id + '/members', {
            email_address: data.email,
            status: 'subscribed',
            merge_fields: {
                'FNAME': data.firstname,
                'LNAME': data.lastname,
                'BIRTHDAY': '',
            }
        }).then(function (results) {
             console.log('Subscription works');
             callback(undefined, results);
            // console.log("results",results);
            
        }).catch(function (err) {
             console.log('Subscription fail');
            // console.log("err==", err);
            callback(err);
        });
    }

    router.get('/subscribe', function(req, res, next){
        var Mailchimp = require('mailchimp-api-v3');

        var mailchimp = new Mailchimp("35d069c1e5a159c9bb5e3a2d4cfe6b02-us17");

        //Subscribe new email to list with proper merge fields
        const list_id = "5b3279091c"
        mailchimp.post('/lists/' + list_id + '/members', {
            email_address: "chauhan.shivam190@live.com",
            status: 'subscribed',
            merge_fields: {
                'FNAME': "shivam",
                'LNAME': "Chauhan",
                'BIRTHDAY': '',
            }
        }).then(function (results) {
            //console.log('Subscription works');
            console.log("results",results);
            res.send(results);
        }).catch(function (err) {
            //console.log('Subscription fail');
            console.log("err==", err);
            res.send(err);
         });
    })


    router.get('/host-list/:page*?', async function(req, res, next) {
        var User = helper.getModel("user");
        var ClassType = helper.getModel("class_type");
        var conditions = { approved: true, status: true, user_type: 2 };
        var perPage = parseInt(process.env.PER_PAGE);
        var page = req.params.page || 1;

        var $sort = { organizationName: 1 }
        var sort_type = "";
        var searchKeyword ="";
        var searchCategory = "";
        
        if(req.query.sort && req.query.sort=='recently-added'){
            $sort = { created_at: -1 }
            sort_type = req.query.sort;
        }
        if(req.query.name && req.query.name!=""){
            searchKeyword = req.query.name;
            conditions = {...conditions,
                            name: new RegExp('.*' + searchKeyword + '.*', "i")
                        };
        }
        if(req.query.category && req.query.category!=""){
            searchCategory = req.query.category;
            conditions = {...conditions,
                            uCategory: searchCategory
                        };
        }

        console.info("sort by === ", $sort)
        console.info("sort type === ", sort_type)

        var totalHosts = await User.countDocuments(conditions);
        var allHostList = await User.find({ approved: true, status: true,user_type: 2});
        var allCategories = await ClassType.find({status: true}).sort({"name":1});

        User
        .find(conditions)
        .populate({
            path: "uCategory",
            select: "name slug image",
        })
        .skip(perPage * page - perPage)
        .limit(perPage)
        .sort($sort)
        .exec(function (err, userList) {
            if (err) {

                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else {
                var pagination_html = "";
                var pages = Math.ceil(totalHosts / perPage);
                var i = Number(page) > 5
                    ? Number(page) - 4
                    : 1;
                for (; i <= Number(page) + 4 && i <= pages; i++) {
                    if (i == page) {
                        pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
                    } else {
                        var queryURL = '/host-list/'+i;
                        if(searchCategory){
                            queryURL = '/host-list/'+i+'?category='+searchCategory
                        }
                        if(sort_type){
                            queryURL = '/host-list/'+i+'?category='+searchCategory+'&sort='+sort_type
                        }
                        pagination_html += '<li class="page-item"><a class="page-link" href="'+queryURL+'">' + i + "</a></li>";
                    }
                    if (i == Number(page) + 4 && i < pages) {
                        pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
                    }
                }

                res.render('common/host-list', {
                    title: 'Punjab Trading Company Hosts List',
                    userinfo: req.userinfo,
                    hostList: userList,
                    allHostList: allHostList,
                    current: page,
                    pages: pages,
                    pagination_html: pagination_html,
                    sort_type: sort_type,
                    searchKeyword: searchKeyword,
                    searchCategory: searchCategory,
                    allCategories: allCategories,
                    error: false
                });
            }
        });
    });

    var formatPhoneNumber = (str, countryCode) => {
        
        const phoneUtil = require('google-libphonenumber').PhoneNumberUtil.getInstance();
        console.log("PHONE NUMBER ==== "+ str);
        var tel = phoneUtil.parse(str, countryCode);
        var PNF = require('google-libphonenumber').PhoneNumberFormat;
        var PNT = require('google-libphonenumber').PhoneNumberType;
        if(countryCode=="US" || countryCode=="USA")
            return phoneUtil.format(tel, PNF.NATIONAL)
        else 
            return phoneUtil.format(tel, PNF.INTERNATIONAL)
    }

    router.get('/host-profile/:username', async function(req, res, next) {
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        if(!req.params.username){
            return res.redirect("/");
        }

        var _loadUserActivities = function(conditions, callback){

            ActivitySchedule.aggregate([
                { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
                {
                    $lookup:{
                         from:"users",
                         localField:"reviews.user_id",
                         foreignField:"_id",
                         as:"reviews_data",
                    }
                },

                {
                    $lookup:{
                        from:"users",
                        localField:"user_id",
                        foreignField:"_id",
                        as:"user_data"
                    }
                },
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $unwind:"$user_data"
                },
                {
                    $unwind:"$activity_category_data"
                },
                {
                    $project:{
                        _id:"$_id",
                        activity_id:"$_id",
                        name: "$name",
                        short_name: "$short_name",
                        slug: "$slug",
                        image: "$image",
                        amount: "$amount",
                        activity_type: "$activity_type",
                        description: "$description",
                        format: "$format",
                        weekday: "$weekday",
                        created_at:"$created_at",
                        start_date: "$start_date",
                        end_date: "$end_date",
                        start_time: "$start_time",
                        timezone: "$timezone",
                        duration_type: "$duration_type",
                        duration: "$duration",
                        ageGroupType: "$ageGroupType",
                        ageGroup: "$ageGroup",
                        ageFrom: "$ageFrom",
                        ageTo: "$ageTo",
                        activity_nature: "$activity_nature",
                        recurringFrequency: "$recurringFrequency",
                        recurrence: "$recurrence",
                        recurring: "$recurring",
                        schedule:"$schedule",
                        user_id:"$user_id",
                        user_data:"$user_data",
                        activity_category_data: "$activity_category_data",
                        reviews: "$reviews",
                        ratingAverage: "$ratingAverage",
                    }
                },
                {
                    $match: conditions
                },

                { "$sort": { "created_at": -1 } },
                
            ]).exec(callback);
        }

        User
        .findOne({
            approved: true,
            status: true,
            username: req.params.username,
            user_type: 2,
        }, async function (err, user) {
            if (err) {

                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else {
                if(!user){
                    return res.redirect("/");
                }else{

                    var userReviews = await ActivitySchedule .find({user_id: user._id }, {reviews:1}).populate({path: "reviews.user_id",select: "name image",}).sort({"created_at":-1});
        
                    var mongoose = require("mongoose");
                    var userConditions = { user_id: mongoose.Types.ObjectId(user._id) };
                    _loadUserActivities(userConditions, function(errors, userActivities) {

                        if(errors){
                            req.flash("error_messages", "Something went wrong, please try again: " + errors);
                            return res.redirect("/host-list");
                        }else{
                            var currentDate = new Date();
                            var dt = new Date();
                            currentDate.setHours(0,0,0,0);
                            var myReviews = [];
                            userReviews.map(e => {
                                if(e.reviews && e.reviews.length){
                                    e.reviews.forEach(function(re, index){
                                        myReviews.push(re);
                                    });
                                }
                            });
                            user = user.toObject();
                            user.phone = formatPhoneNumber(user.phone+'', user.country);
                            res.render('common/host-profile', {
                                title: 'Punjab Trading Company Host Profile',
                                userinfo: req.userinfo,
                                userProfile: user,
                                userActivities: reformatActivity(userActivities, currentDate),
                                currentDateTime: currentDate.getTime(),
                                myReviews: myReviews,
                                error: false
                            });
                        }
                    })
                }
            }
        });
    });

    // Regular Expression for removing special characters
    RegExp.escape = function(str) {
        return String(str).replace(/([.*+?^=!:${}()|\[\]\/\\])/g, "\\$1");
    }


    reformatActivity = function(activitySearchResults, currentDate){

        return activitySearchResults.map(activity_detail=>{
            activity_detail.start_date = activity_detail.start_date - ( parseFloat(activity_detail.timezone) * 60 * 60 * 1000 );
            activity_detail.end_date = activity_detail.end_date - ( parseFloat(activity_detail.timezone) * 60 * 60 * 1000 );
            
            var activityStartDate = new Date(activity_detail.start_date);
            var activityEndDate = new Date(activity_detail.end_date)

            if(activity_detail.activity_nature!='1' && activityStartDate < currentDate && currentDate <= activityEndDate ){ // If activity is not simple
                
                if( activity_detail.recurring){
                    var moment = require("moment");
                    var recurrence = activity_detail.recurrence;
                    var recurringFrequency = activity_detail.recurringFrequency || 1;

                    var availableDate = [];
                    if( recurrence=="DAILY"){
                        while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                            var d = activityStartDate;
                            d.setDate(activityStartDate.getDate() + recurringFrequency)
                            if(d>=currentDate){ // Get Only current and Future dates
                                var dt = moment(d).format("x");
                                availableDate.push(parseInt(dt));
                            }
                        }
                        if(availableDate && availableDate.length)
                            activity_detail.start_date = availableDate.shift();
                    }else if( recurrence=="WEEKLY"){
                        if(recurringFrequency>1){

                            if(activity_detail.weekday && activity_detail.weekday.length){
                              activity_detail.weekday.forEach(function(sw, ind){
                                var abc = moment(activityStartDate).day(sw);
                                var xyz = abc.format();
                                for (var d = new Date(xyz); d <= activityEndDate; d.setDate(d.getDate() + recurringFrequency * 7)) {
                                  var dt = moment(d, "YYYY-MM-DD HH:mm:ss")
                                  var startDayName = dt.format('dddd');
                                  if(activity_detail.weekday.indexOf(startDayName)!= -1){
                                    if(d>=currentDate){ // Get Only current and Future dates
                                        var dt = moment(d).format("x");
                                        availableDate.push(parseInt(dt));
                                    }
                                  }
                                }
                              })
                            if(availableDate && availableDate.length)
                                activity_detail.start_date = availableDate.shift();
                            }else{
                                while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                    var d = activityStartDate;
                                    d.setDate(activityStartDate.getDate() + recurringFrequency * 7)
                                    if(d>=currentDate){ // Get Only current and Future dates
                                        var dt = moment(d).format("x");
                                        availableDate.push(parseInt(dt));
                                    }
                                }
                                if(availableDate && availableDate.length)
                                    activity_detail.start_date = availableDate.shift();
                            }
                        }else{
                            while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                var d = activityStartDate;
                                d.setDate(activityStartDate.getDate() + recurringFrequency)

                                if(d>=currentDate){ // Get Only current and Future dates
                                    var dt = moment(d).format("x");
                                    var dt2 = moment(d, "YYYY-MM-DD HH:mm:ss")
                                    var startDayName = dt2.format('dddd');
                                    if(activity_detail.weekday && activity_detail.weekday.length && activity_detail.weekday.indexOf(startDayName)!= -1){
                                        availableDate.push(parseInt(dt));
                                    }
                                    else if(!activity_detail.weekday || !activity_detail.weekday.length){
                                        availableDate.push(parseInt(dt));
                                    }
                                }
                            }
                            if(availableDate && availableDate.length)
                                activity_detail.start_date = availableDate.shift(); 
                        }                            
                    }else if(recurrence=="MONTHLY"){
                        while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                            var d = activityStartDate;
                            d.setMonth(activityStartDate.getMonth() + recurringFrequency)
                            if(d>=currentDate){ // Get Only current and Future dates
                                var dt = moment(d, "YYYY-MM-DD").format("x");
                                availableDate.push(parseInt(dt));
                            }
                        }
                        if(availableDate && availableDate.length)
                            activity_detail.start_date = availableDate.shift();                            
                    }else if(recurrence=="YEARLY"){
                        while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                            var d = activityStartDate;
                            d.setFullYear(activityStartDate.getFullYear() + recurringFrequency)
                            if(d>=currentDate){ // Get Only current and Future dates
                                var dt = moment(d, "YYYY-MM-DD").format("x");
                                availableDate.push(parseInt(dt));
                            }
                        }
                        if(availableDate && availableDate.length)
                            activity_detail.start_date = availableDate.shift();
                    }

                }else{
                    activity_detail.start_date = currentDate.getTime();
                }
            }else if( activity_detail.activity_nature=='1' && activityStartDate < currentDate && currentDate <= activityEndDate){
                activity_detail.start_date = currentDate.getTime();
            }
            return activity_detail;
        })
    }

    /**
        @@ Activity Search Page
    **/

    router.get('/activity-search', async function(req, res, next) {

        var categoryName = req.query['q'];
        var searchKeyword = req.query['searchKeyword'] || '';
        var activityAmount = req.query.amount || 0;
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var conditions = { };
        if(categoryName && categoryName!='all')
            conditions["activity_category_data.slug"] = categoryName;
        if(searchKeyword)
            conditions = {...conditions,
                            $or: [
                                    { "name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "user_data.name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "user_data.organizationName": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "activity_subcategory_data.name": new RegExp(RegExp.escape(searchKeyword), "i") }

                                ]
                        };
        if(activityAmount)
            
            conditions = {...conditions,
                            "amount" : { $lte : parseInt(activityAmount) }
                        };
        console.log("conditions", conditions)
        var mongoose = require("mongoose");
        // var perPage = parseInt(process.env.PER_PAGE);
        var perPage = 30;
        var page = 1;
        try {
            var totalActivitiesCount = await ActivitySchedule.aggregate([
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $lookup: {
                        from: "sub_categories",
                        localField: "activity_subcategory",
                        foreignField: "_id",
                        as: "activity_subcategory_data"
                    }
                },
                { $match: conditions },
                {
                    $count: "activity_count"
                }
                
            ]);
            var totalActivities  = (totalActivitiesCount && totalActivitiesCount.length)?totalActivitiesCount[0].activity_count:0;
            var activitySearchResults = await ActivitySchedule.aggregate([
                // { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
                {
                    $lookup:{
                        from:"users",
                        localField:"user_id",
                        foreignField:"_id",
                        as:"user_data"
                    }
                },
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $lookup: {
                        from: "sub_categories",
                        localField: "activity_subcategory",
                        foreignField: "_id",
                        as: "activity_subcategory_data"
                    }
                },
                {
                    $unwind:"$user_data"
                },
                {
                    $unwind:"$activity_category_data"
                },
                {
                    $project:{
                        _id:"$_id",
                        activity_id:"$_id",
                        name: "$name",
                        short_name: "$short_name",
                        format: "$format",
                        slug: "$slug",
                        image: "$image",
                        amount: "$amount",
                        activity_type: "$activity_type",
                        description: "$description",
                        created_at:"$created_at",
                        ageGroupType: "$ageGroupType",
                        ageGroup: "$ageGroup",
                        ageFrom: "$ageFrom",
                        ageTo: "$ageTo",
                        activity_nature: "$activity_nature",
                        user_id:"$user_id",
                        user_data:"$user_data",
                        activity_category_data: "$activity_category_data",
                        activity_subcategory_data: "$activity_subcategory_data",
                    }
                },
                {
                    $match: conditions
                },
                { "$sort": { "short_name": 1 } },
                { $skip : perPage * page - perPage },
                { "$limit": perPage },
                
            ]);

            var pagination_html = "";
            var pages = Math.ceil(totalActivities / perPage);
            var i = Number(page) > 5
                ? Number(page) - 4
                : 1;
            for (; i <= Number(page) + 4 && i <= pages; i++) {
                if (i == page) {
                    pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
                } else {
                    pagination_html += '<li class="page-item"><a class="page-link" href="/activity_search/' + i + '">' + i + "</a></li>";
                }
                if (i == Number(page) + 4 && i < pages) {
                    pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
                }
            }

            var allCategories = await ClassType.aggregate([
                {
                    $project:{
                        _id:"$_id",
                        status:"$status",
                        name: "$name",
                        slug: "$slug",
                        icon: "$icon",
                    }
                },
                {
                    $match: {status: true}
                },
                { "$sort": { "name": 1 } },
                
            ]);
            var currentDate = new Date();
            var dt = new Date();
            currentDate.setHours(0,0,0,0);

            res.render('common/single-category', {
                title: 'Product',
                userinfo: req.userinfo,
                // activityList: reformatActivity(activitySearchResults, currentDate),
                activityList: activitySearchResults,
                categoryName: categoryName,
                searchKeyword: searchKeyword,
                activityAmount: activityAmount,
                allCategories: allCategories,
                currentDateTime: currentDate.getTime(),
                current: page,
                pages: pages,
                pagination_html: pagination_html,
                error: false
            });
        }catch(err) {
            console.error("Error in Product Search By Category === ", err.message);
            res.render('error', {
                title: 'Product Search',
                userinfo: req.userinfo,
            });
        }
    });

    /**
        @@ Activity Search with AJAX Request
        @@ Pagination Request
    **/

    router.get('/activity_search/:page*?', async function(req, res, next) {

        var activityType = req.query['activityType'];
        var format = req.query['format'];
        var searchKeyword = req.query.searchKeyword || ""
        var activityAmount = req.query.amount || 0;
        var activityRating = req.query.activityRating || 0;
        var holidayName = req.query.holidayName || ""
        var occasionName = req.query.occasionName || ""
        var categorySlug = req.query.categorySlug || ""
        var cityName = req.query.city || ""
        var stateName = req.query.state || ""
        var zip = req.query.zip || ""
        var ageGroup = req.query.ageGroup || ""
        var activity_start_date = req.query.activity_start_date || ""
        var activity_start_time = req.query.activity_start_time || ""
        var selected_days = req.query.selected_days || ""
        var duration = req.query.duration || "";
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var conditions = { };

        var currentDate = new Date();        
        currentDate.setHours(0,0,0,0);
        
        if(searchKeyword)
            conditions = {...conditions,
                        $or: [
                                { "name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                { "user_data.name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                { "user_data.organizationName": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                { "activity_subcategory_data.name": new RegExp(RegExp.escape(searchKeyword), "i") }

                            ]
                        };

        if(activityType)
            conditions = {...conditions,
                            activity_type: activityType
                        };
        if(format)
            conditions = {...conditions,
                            format: format
                        };
                        
        if(activityAmount && activityAmount!=''){
            if(activityAmount == 100) //upto 100
                conditions = {...conditions,
                            "amount" : { $lte : parseInt(activityAmount) }
                            }

            if(activityAmount == 200) // 100-200
                conditions = {...conditions,
                            "amount" : { $gte: 100, $lte : parseInt(activityAmount) }
                            }

            if(activityAmount == 500) // 200-500
                conditions = {...conditions,
                            "amount" : { $gte: 200, $lte : parseInt(activityAmount) }
                            }

            if(activityAmount == 1000) // 500-1000
                conditions = {...conditions,
                            "amount" : { $gte: 500, $lte : parseInt(activityAmount) }
                            }

            if(activityAmount == "1000plus")
                conditions = {...conditions,
                            "amount" : { $gte : parseInt(1000) }
                        };                 
        }
        if(activityRating)
            conditions = {...conditions,
                            ratingAverage: { $lte : parseInt(activityRating) }
                        };
        if(holidayName && holidayName!="")
            conditions = {...conditions,
                            holidayName: holidayName
                        };

        if(occasionName && occasionName!="")
            conditions = {...conditions,
                            occasionName: occasionName
                        };

        if(categorySlug && categorySlug!="")
            conditions = {...conditions,
                            "activity_category_data.slug": categorySlug
                        };
        if(ageGroup && ageGroup!="") {

            if(ageGroup=="0-5")
                conditions = {...conditions,
                        $or: [
                                { "ageFrom": 2 },
                                { "ageFrom": { $gte: 0 }, "ageTo": { $lte: 5 }  },
                                { "ageTo": { $gte: 5 }, "ageFrom": { $gte: 0, $lte: 5 } },
                                { "ageGroup": "5" },
                                { "ageGroup" : "0-5" },
                                { "ageGroupType" : "all-ages" },
                            ]
                        };

            if(ageGroup=="6-10")
                conditions = {...conditions,
                        $or: [

                                { "ageFrom": { $gte: 6 }, "ageTo": { $lte: 10 } },
                                { "ageFrom": { $lte: 6 }, "ageTo": { $gte: 10 } },
                                { "ageFrom": { $lte: 6 }, "ageTo": { $gte: 6, $lte: 10 } },
                                { "ageTo": { $gte: 10 }, "ageFrom": { $gte: 6, $lte: 10 } },
                                { "ageGroup": "6" },
                                { "ageGroup": "10" },
                                { "ageGroup" : "6-10" },
                                { "ageGroupType" : "all-ages" }
                            ]
                        };

            if(ageGroup=="11-13")
                conditions = {...conditions,
                        $or: [

                                { "ageFrom": { $gte: 11 }, "ageTo": { $lte: 13 } },
                                { "ageFrom": { $lte: 11 }, "ageTo": { $gte: 13 } },
                                { "ageFrom": { $lte: 11 }, "ageTo": { $gte: 11, $lte: 13 } },
                                { "ageTo": { $gte: 13 }, "ageFrom": { $gte: 11, $lte: 13 } },
                                { "ageGroup": "11" },
                                { "ageGroup": "13" },
                                { "ageGroup" : "11-13" },
                                { "ageGroupType" : "all-ages" }
                            ]
                        };

            if(ageGroup=="14-18")
                conditions = {...conditions,
                        $or: [
                                { "ageFrom": { $gte: 14 }, "ageTo": { $lte: 18 } },
                                { "ageFrom": { $lte: 14 }, "ageTo": { $gte: 18 } },
                                { "ageFrom": { $lte: 14 }, "ageTo": { $gte: 14, $lte: 18 } },
                                { "ageTo": { $gte: 18 }, "ageFrom": { $gte: 14, $lte: 18 } },
                                { "ageGroup": "14" },
                                { "ageGroup": "18" },
                                { "ageGroup" : "14-18" },
                                { "ageGroupType" : "all-ages" }
                            ]
                        };

            if(ageGroup=="18plus")
                conditions = {...conditions,
                        $or: [
                                { "ageGroup": "18", "ageGroupType": "age-or-older" },
                                { "ageGroup": "20", "ageGroupType": "age-or-older" },
                                { "ageGroup": "65", "ageGroupType": "age-or-older" },
                                { "ageGroupType" : "all-ages" }
                            ]
                        };

            // if(ageGroup=="all")
            //     conditions = {...conditions,
            //                  "ageGroupType" : "all-ages"
            //             };
            if(ageGroup=="0-12")
                conditions = {...conditions,
                        $or: [
                                { "ageFrom": { $gte: 0 }, "ageTo": { $lte: 12 } },
                                { "ageFrom": { $lte: 0 }, "ageTo": { $gte: 12 } },
                                { "ageFrom": { $lte: 0 }, "ageTo": { $gte: 0, $lte: 12 } },
                                { "ageTo": { $gte: 12 }, "ageFrom": { $gte: 0, $lte: 12 } },
                                { "ageGroup": "12" },
                                { "ageGroup" : "0-5" },
                                { "ageGroup" : "6-10" },
                                { "ageGroup" : "11-13" }
                            ]
                        };
        }

        

        if(activity_start_time)
            conditions = {...conditions,
                            start_time: activity_start_time
                        };
        if(selected_days){
            selected_days = selected_days.split(",");
            conditions = {...conditions,
                            "weekday" : { $in: selected_days }
                        };
        }
        // Sorting Feature
        var $sort = { short_name: 1 }
        if(req.query.sort && req.query.sort=='price-lower-to-higher'){
            $sort = { "amount": 1 }
        }
        if(req.query.sort && req.query.sort=='price-higher-to-lower'){
            $sort = { "amount": -1 }
        }
        if(req.query.sort && req.query.sort=='recently-added'){
            $sort = { created_at: -1 }
        }

        console.log("activity search conditions == ", conditions)

        var mongoose = require("mongoose");
        // var perPage = parseInt(process.env.PER_PAGE);
        var perPage = 8;

        var page = req.params.page || 1;

        if(req.query.activity_radius){
            var latitude = 0
            var longitude = 0
            if(req.userinfo.user){
                var user_detail = await User.findOne({_id: req.userinfo.user._id});
                latitude = user_detail.latitude || 0;
                longitude = user_detail.longitude || 0;
            }
            if(cityName && stateName && zip) {
                // Save Coordinates
                // const NodeGeocoder = require('node-geocoder');
         
                // const options = {
                //   provider: 'google',
                 
                //   // Optional depending on the providers
                //   apiKey: 'AIzaSyDfeaUl6u3lXTtcxDJ6dGWMsV1Y6B6Kbi8', // for Mapquest, OpenCage, Google Premier
                //   formatter: null // 'gpx', 'string', ...
                // };
                 
                // const geocoder = NodeGeocoder(options);
                 
                // var city = cityName.replace(/ /g,"+");
                // var state = stateName.replace(/ /g,"+");
                // var zip = zip.replace(/ /g,"+");
                // // Using callback
                // const result = await geocoder.geocode(city+"+"+state+"+"+zip);

                // var latitude = result[0].latitude
                // var longitude = result[0].longitude
            }

            console.log("latitude == ", latitude)
            console.log("longitude == ", longitude)

            let activity_radius = req.query.activity_radius;
            $maxDistance = activity_radius * 1609.34; // Convert Miles to Meter
            var totalActivitiesCount = await ActivitySchedule.aggregate([
                                        {
                                            $geoNear: {
                                                near: {
                                                  type: "Point",
                                                  coordinates: [ longitude , latitude ]
                                                },
                                                key: "geoLocation",
                                                distanceField: "distance",
                                                maxDistance: $maxDistance,
                                                spherical: true
                                            }
                                        },
                                        {
                                            $lookup: {
                                                from: "class_types",
                                                localField: "activity_category",
                                                foreignField: "_id",
                                                as: "activity_category_data"
                                            }
                                        },
                                        {
                                            $lookup: {
                                                from: "sub_categories",
                                                localField: "activity_subcategory",
                                                foreignField: "_id",
                                                as: "activity_subcategory_data"
                                            }
                                        },
                                        { $match: conditions },
                                        { $group : {_id : null, count : { $sum : 1 } } },
                                        
                                    ]);
            var totalActivities  = (totalActivitiesCount && totalActivitiesCount.length)?totalActivitiesCount[0].count:0;
            var activitySearchResults = await ActivitySchedule.aggregate([                    
                    {
                        $geoNear: {
                            near: {
                              type: "Point",
                              coordinates: [ longitude , latitude ]
                            },
                            key: "geoLocation",
                            distanceField: "distance",
                            maxDistance: $maxDistance,
                            spherical: true
                        }
                    },
                    { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
                    {
                        $lookup:{
                            from:"users",
                            localField:"user_id",
                            foreignField:"_id",
                            as:"user_data"
                        }
                    },
                    {
                        $lookup: {
                            from: "class_types",
                            localField: "activity_category",
                            foreignField: "_id",
                            as: "activity_category_data"
                        }
                    },
                    {
                        $lookup: {
                            from: "sub_categories",
                            localField: "activity_subcategory",
                            foreignField: "_id",
                            as: "activity_subcategory_data"
                        }
                    },
                    {
                        $unwind:"$user_data"
                    },
                    {
                        $unwind:"$activity_category_data"
                    },
                    {
                        $project:{
                            _id:"$_id",
                            activity_id:"$_id",
                            name: "$name",
                            short_name: "$short_name",
                            slug: "$slug",
                            image: "$image",
                            amount: "$amount",
                            activity_type: "$activity_type",
                            format: "$format",
                            description: "$description",
                            holidayName: "$holidayName",
                            occasionName: "$occasionName",
                            schedule:"$schedule",
                            weekday: "$weekday",
                            created_at:"$created_at",
                            start_date: "$start_date",
                            end_date: "$end_date",
                            start_time: "$start_time",
                            timezone: "$timezone",
                            duration_type: "$duration_type",
                            duration: "$duration",
                            ageGroupType: "$ageGroupType",
                            ageGroup: "$ageGroup",
                            ageFrom: "$ageFrom",
                            ageTo: "$ageTo",
                            activity_nature: "$activity_nature",
                            recurringFrequency: "$recurringFrequency",
                            recurrence: "$recurrence",
                            recurring: "$recurring",
                            schedule_length_mins: "$schedule_length_mins",
                            user_id:"$user_id",
                            user_data:"$user_data",
                            activity_category_data: "$activity_category_data",
                            activity_subcategory_data: "$activity_subcategory_data",
                            ratingAverage: "$ratingAverage"
                        }
                    },
                    {
                        $match: conditions
                    },
                    { "$sort": $sort },
                    { $skip : perPage * page - perPage },
                    { "$limit": perPage },
                    
                    
            ]);
        }else{
            var totalActivitiesCount = await ActivitySchedule.aggregate([
                                        {
                                            $lookup: {
                                                from: "class_types",
                                                localField: "activity_category",
                                                foreignField: "_id",
                                                as: "activity_category_data"
                                            }
                                        },
                                        {
                                            $lookup: {
                                                from: "sub_categories",
                                                localField: "activity_subcategory",
                                                foreignField: "_id",
                                                as: "activity_subcategory_data"
                                            }
                                        },
                                        { $match: conditions },
                                        {
                                            $count: "activity_count"
                                        }
                                        
                                    ]);
            var totalActivities  = (totalActivitiesCount && totalActivitiesCount.length)?totalActivitiesCount[0].activity_count:0;

            var activitySearchResults = await ActivitySchedule.aggregate([
            
                {
                    $lookup:{
                        from:"users",
                        localField:"user_id",
                        foreignField:"_id",
                        as:"user_data"
                    }
                },
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $lookup: {
                        from: "sub_categories",
                        localField: "activity_subcategory",
                        foreignField: "_id",
                        as: "activity_subcategory_data"
                    }
                },
                {
                    $unwind:"$user_data"
                },
                {
                    $unwind:"$activity_category_data"
                },
                {
                    $project:{
                        _id:"$_id",
                        activity_id:"$_id",
                        name: "$name",
                        short_name: "$short_name",
                        slug: "$slug",
                        image: "$image",
                        amount: "$amount",
                        activity_type: "$activity_type",
                        description: "$description",
                        created_at:"$created_at",
                        ageGroupType: "$ageGroupType",
                        ageGroup: "$ageGroup",
                        ageFrom: "$ageFrom",
                        ageTo: "$ageTo",
                        activity_nature: "$activity_nature",
                        user_id:"$user_id",
                        user_data:"$user_data",
                        activity_category_data: "$activity_category_data",
                        activity_subcategory_data: "$activity_subcategory_data",
                    }
                },
                {
                    $match: conditions
                },
                { "$sort": $sort },
                { $skip : perPage * page - perPage },
                { "$limit": perPage },
            ]);
        }
        console.log(totalActivities+ " activity search results found");
        console.log(activitySearchResults.length+ " activity search results found");
        var pagination_html = "";
        var pages = Math.ceil(totalActivities / perPage);
        var i = Number(page) > 5
            ? Number(page) - 4
            : 1;
        for (; i <= Number(page) + 4 && i <= pages; i++) {
            if (i == page) {
                pagination_html += '<li class=""><a class="current">' + i + "</a></li>";
            } else {
                pagination_html += '<li class=""><a class="" href="/activity_search/' + i + '">' + i + "</a></li>";
            }
            if (i == Number(page) + 4 && i < pages) {
                pagination_html += '<li class="disabled page-item"><a class="">...</a></li>';
            }
        }        
        
        return res.render('ajax/activity-search-results', {
            title: 'Product Search',
            userinfo: req.userinfo,
            activitySearchResults: activitySearchResults,
            currentDateTime: currentDate.getTime(),
            current: page,
            pages: pages,
            pagination_html: pagination_html,
            error: false
        });
        res.end();
    });
    

    /**
        @@ All Categoriess
    **/

    router.get('/category', function(req, res, next) {
        res.render('common/category', {
            title: 'Punjab Trading Company Category',
            userinfo: req.userinfo,
            error: false
        });
    });

    router.get('/category/:categorySlug', async function(req, res, next) {
        var categorySlug = req.params['categorySlug'];
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var searchKeyword = "";
        var conditions = { };
        if(categorySlug && categorySlug!='all')
            conditions["activity_category_data.slug"] = categorySlug;

        var perPage = 30;
        var page = 1;
        var totalActivitiesCount = await ActivitySchedule.aggregate([
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            { $match: conditions },
            {
                $count: "activity_count"
            }
            
        ]);
        var totalActivities  = (totalActivitiesCount && totalActivitiesCount.length)?totalActivitiesCount[0].activity_count:0;

        var pagination_html = "";
        var pages = Math.ceil(totalActivities / perPage);
        var i = Number(page) > 5
            ? Number(page) - 4
            : 1;
        for (; i <= Number(page) + 4 && i <= pages; i++) {
            if (i == page) {
                pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
            } else {
                pagination_html += '<li class="page-item"><a class="page-link" href="/activity_search/' + i + '">' + i + "</a></li>";
            }
            if (i == Number(page) + 4 && i < pages) {
                pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
            }
        }

        var allCategories = await ClassType.aggregate([
            {
                $project:{
                    _id:"$_id",
                    status:"$status",
                    name: "$name",
                    slug: "$slug",
                    icon: "$icon",
                }
            },
            {
                $match: {status: true}
            },
            { "$sort": { "name": 1 } },
            
        ]);

        ActivitySchedule.aggregate([
            { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $project:{
                    _id:"$_id",
                    activity_id:"$_id",
                    name: "$name",
                    short_name: "$short_name",
                    slug: "$slug",
                    image: "$image",
                    amount: "$amount",
                    activity_type: "$activity_type",
                    description: "$description",
                    schedule:"$schedule",
                    format: "$format",
                    weekday: "$weekday",
                    created_at:"$created_at",
                    start_date: "$start_date",
                    end_date: "$end_date",
                    start_time: "$start_time",
                    timezone: "$timezone",
                    duration_type: "$duration_type",
                    duration: "$duration",
                    ageGroupType: "$ageGroupType",
                    ageGroup: "$ageGroup",
                    ageFrom: "$ageFrom",
                    ageTo: "$ageTo",
                    activity_nature: "$activity_nature",
                    recurringFrequency: "$recurringFrequency",
                    recurrence: "$recurrence",
                    recurring: "$recurring",
                    user_id:"$user_id",
                    user_data:"$user_data",
                    activity_category_data: "$activity_category_data",
                    ratingAverage: "$ratingAverage"
                }
            },
            {
                $match: conditions
            },
            { "$sort": { "name": 1 } },
            { $skip : perPage * page - perPage },
            { "$limit": perPage },
            
        ]).exec(function(err, results) {
            if(err){
                //....Error occured
                console.log("Category Search err", err)
                res.render('error', {
                    title: 'Punjab Trading Company Error',
                    error: true
                });
                
            }else{
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);
                res.render('common/single-category', {
                    title: categorySlug,
                    userinfo: req.userinfo,
                    activityList: reformatActivity(results, currentDate),
                    currentDateTime: currentDate.getTime(),
                    categoryName: categorySlug,
                    searchKeyword: searchKeyword,
                    current: page,
                    pages: pages,
                    pagination_html: pagination_html,
                    allCategories: allCategories,
                    error: false
                });
            }
        })
    });

    router.get('/subcategory/:subCategoryName', function(req, res, next) {
        var subCategoryName = req.params['subCategoryName'] || "";
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var conditions = { };
        if(subCategoryName)
            conditions["activity_subcategory_data.name"] = subCategoryName;

        ActivitySchedule.aggregate([
            { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $lookup: {
                    from: "sub_categories",
                    localField: "activity_subcategory",
                    foreignField: "_id",
                    as: "activity_subcategory_data"
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $project:{
                    _id:"$_id",
                    activity_id:"$_id",
                    name: "$name",
                    short_name: "$short_name",
                    slug: "$slug",
                    image: "$image",
                    amount: "$amount",
                    activity_type: "$activity_type",
                    description: "$description",
                    schedule:"$schedule",
                    format: "$format",
                    weekday: "$weekday",
                    created_at:"$created_at",
                    start_date: "$start_date",
                    end_date: "$end_date",
                    start_time: "$start_time",
                    timezone: "$timezone",
                    duration_type: "$duration_type",
                    duration: "$duration",
                    ageGroupType: "$ageGroupType",
                    ageGroup: "$ageGroup",
                    ageFrom: "$ageFrom",
                    ageTo: "$ageTo",
                    activity_nature: "$activity_nature",
                    recurringFrequency: "$recurringFrequency",
                    recurrence: "$recurrence",
                    recurring: "$recurring",
                    user_id:"$user_id",
                    user_data:"$user_data",
                    activity_subcategory_data: "$activity_subcategory_data",
                    activity_category_data: "$activity_category_data",
                    ratingAverage: "$ratingAverage"
                }
            },
            {
                $match: conditions
            },
            { "$sort": { "name": 1 } }
            
        ]).exec(function(err, results) {
            if(err){
                //....Error occured
                console.log("err", err)
                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            }else{
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);

                res.render('common/single-sub-category', {
                    title: subCategoryName,
                    userinfo: req.userinfo,
                    activityList: reformatActivity(results, currentDate),
                    currentDateTime: currentDate.getTime(),
                    error: false
                });
            }
        })
    });
    /**
        @ Recently Added
    **/
    router.get('/recently-added', function(req, res, next) {
        var categoryName = req.query['q'];
        var searchKeyword = req.query['searchKeyword'];
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var conditions = { };

        ActivitySchedule.aggregate([
            { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $project:{
                    _id:"$_id",
                    activity_id:"$_id",
                    name: "$name",
                    short_name: "$short_name",
                    slug: "$slug",
                    image: "$image",
                    amount: "$amount",
                    activity_type: "$activity_type",
                    description: "$description",
                    schedule:"$schedule",
                    format: "$format",
                    weekday: "$weekday",
                    created_at:"$created_at",
                    start_date: "$start_date",
                    end_date: "$end_date",
                    start_time: "$start_time",
                    timezone: "$timezone",
                    duration_type: "$duration_type",
                    duration: "$duration",
                    ageGroupType: "$ageGroupType",
                    ageGroup: "$ageGroup",
                    ageFrom: "$ageFrom",
                    ageTo: "$ageTo",
                    activity_nature: "$activity_nature",
                    recurringFrequency: "$recurringFrequency",
                    recurrence: "$recurrence",
                    recurring: "$recurring",
                    user_id:"$user_id",
                    user_data:"$user_data",
                    activity_category_data: "$activity_category_data",
                    ratingAverage: "$ratingAverage"
                }
            },
            {
                $match: conditions
            },

            { "$sort": { "created_at": -1 } },
            { "$limit": 20 },
            
        ]).exec(function(err, results) {
            if(err){
                //....Error occured
                console.log("err", err)
                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            }else{
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);

                res.render('common/recently-added', {
                    title: 'Punjab Trading Company Category',
                    userinfo: req.userinfo,
                    activityList: reformatActivity(results, currentDate),
                    currentDateTime: currentDate.getTime(),
                    error: false
                });
            }
        })
    });


    /**
        @ Recently Added
    **/
    router.get('/recently-viewed', function(req, res, next) {
        // Check user is loggedin or not
        if(!req.userinfo.user){
            req.flash("error_messages", "Authentication failed.");
            return res.redirect("/login"); //Redirect to Home Page
        }
        var categoryName = req.query['q'];
        var searchKeyword = req.query['searchKeyword'];
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ActivityView = helper.getModel("activity_view");
        var mongoose = require("mongoose");
        var conditions = { user_id: mongoose.Types.ObjectId(req.userinfo.user._id) };

        ActivityView.aggregate([
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $lookup:{
                    from:"users",
                    localField:"host_id",
                    foreignField:"_id",
                    as:"host_data"
                }
            },
            {
                $lookup: {
                    from: "activities",
                    localField: "activity_id",
                    foreignField: "_id",
                    as: "activity_data"
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_data.activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $unwind:"$host_data"
            },
            {
                $unwind:"$activity_data"
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $project:{
                    _id:"$_id",
                    activity_view_id: "$_id",
                    host_id: "$host_id",
                    viewed_date: "$created_at",
                    user_id: "$user_id",
                    user_data: "$user_data",
                    host_data: "$host_data",
                    activity_data: "$activity_data",
                    name: "$activity_data.name",
                    slug: "$activity_data.slug",
                    image: "$activity_data.image",
                    amount: "$activity_data.amount",
                    activity_type: "$activity_data.activity_type",
                    description: "$activity_data.description",
                    short_name: "$activity_data.short_name",
                    format: "$activity_data.format",
                    weekday: "$activity_data.weekday",
                    created_at:"$activity_data.created_at",
                    start_date: "$activity_data.start_date",
                    end_date: "$activity_data.end_date",
                    start_time: "$activity_data.start_time",
                    timezone: "$activity_data.timezone",
                    duration_type: "$activity_data.duration_type",
                    duration: "$activity_data.duration",
                    ageGroupType: "$activity_data.ageGroupType",
                    ageGroup: "$activity_data.ageGroup",
                    ageFrom: "$activity_data.ageFrom",
                    ageTo: "$activity_data.ageTo",
                    activity_nature: "$activity_data.activity_nature",
                    recurringFrequency: "$activity_data.recurringFrequency",
                    recurrence: "$activity_data.recurrence",
                    recurring: "$activity_data.recurring",
                    activity_category_data: "$activity_category_data"
                }
            },
            {
                $match: conditions
            },

            { "$sort": { "viewed_date": -1 } },
            { "$limit": 20 }
            
        ]).exec(function(err, results) {
            if(err){
                //....Error occured
                console.log("err", err)
                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            }else{
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);
                res.render('common/recently-viewed', {
                    title: 'Punjab Trading Company Recently Viewed',
                    userinfo: req.userinfo,
                    activityList: reformatActivity(results, currentDate),
                    currentDateTime: currentDate.getTime(),
                    error: false
                });
            }
        })
    });

    router.get('/activity-detail/:slug', async function(req, res, next) {
        var ActivitySchedule = helper.getModel("activity");
        var User = helper.getModel("user");
        var _loadUserActivity = function(callback){

            // var awst = ActivitySchedule.aggregate([
                
            //     { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
            //     {
            //         $lookup:{
            //             from:"users",
            //             localField:"reviews.user_id",
            //             foreignField:"_id",
            //             as:"userData",
            //         }
            //     },
              
            // ])
            // .exec(callback);

            ActivitySchedule
            .findOne({slug: req.params.slug})
            .populate([{
                path: "reviews.user_id",
                select: "name image",
            }, { path: 'user_id', select: "name username" }])
            .sort({"created_at":-1})
            .exec(callback);
        }

        let avgRating = await ActivitySchedule.aggregate([
                { $match: { slug: req.params.slug } },
                { $unwind: "$reviews" }, 
                { 
                    $group: {
                        _id: "$_id", 
                        averageRating: { $avg: { $round : [ "$reviews.rating",2 ] }  },
                    } 
                }
        ]);

        _loadUserActivity( async function(errors, activity_detail) {

            if(errors || !activity_detail){
                console.log("errors", errors)
                req.flash("error_messages", "Something went wrong, please try again: " + errors);
                return res.redirect("/");
            }else{
                
                 // Convert to UTC
                activity_detail = activity_detail.toObject();
                activity_detail.start_date = activity_detail.start_date - ( parseFloat(activity_detail.timezone) * 60 * 60 * 1000 );
                activity_detail.end_date = activity_detail.end_date - ( parseFloat(activity_detail.timezone) * 60 * 60 * 1000 );
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);
                var activityStartDate = new Date(activity_detail.start_date);
                var activityEndDate = new Date(activity_detail.end_date)

                if(activity_detail.activity_nature!='1' && activityStartDate < currentDate && currentDate <= activityEndDate ){ // If activity is not simple
                    console.log("Recurring or Subscription Activity ")
                    if( activity_detail.recurring){
                        var moment = require("moment");
                        var recurrence = activity_detail.recurrence;
                        var recurringFrequency = activity_detail.recurringFrequency || 1;
                        console.log("recurrence == ", recurrence)
                        console.log("recurringFrequency == ", recurringFrequency)
                        var availableDate = [];
                        if( recurrence=="DAILY"){
                            while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                var d = activityStartDate;
                                d.setDate(activityStartDate.getDate() + recurringFrequency)
                                if(d>=currentDate){ // Get Only current and Future dates
                                    var dt = moment(d).format("x");
                                    availableDate.push(parseInt(dt));
                                }
                            }
                            if(availableDate && availableDate.length)
                                activity_detail.start_date = availableDate.shift();
                        }else if( recurrence=="WEEKLY"){
                            if(recurringFrequency>1){

                                if(activity_detail.weekday && activity_detail.weekday.length){
                                  activity_detail.weekday.forEach(function(sw, ind){
                                    var abc = moment(activityStartDate).day(sw);
                                    var xyz = abc.format();
                                    for (var d = new Date(xyz); d <= activityEndDate; d.setDate(d.getDate() + recurringFrequency * 7)) {
                                      var dt = moment(d, "YYYY-MM-DD HH:mm:ss")
                                      var startDayName = dt.format('dddd');
                                      if(activity_detail.weekday.indexOf(startDayName)!= -1){
                                        if(d>=currentDate){ // Get Only current and Future dates
                                            var dt = moment(d).format("x");
                                            availableDate.push(parseInt(dt));
                                        }
                                      }
                                    }
                                  })
                                if(availableDate && availableDate.length)
                                    activity_detail.start_date = availableDate.shift();
                                }else{
                                    while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                        var d = activityStartDate;
                                        d.setDate(activityStartDate.getDate() + recurringFrequency * 7)
                                        if(d>=currentDate){ // Get Only current and Future dates
                                            var dt = moment(d).format("x");
                                            availableDate.push(parseInt(dt));
                                        }
                                    }
                                    if(availableDate && availableDate.length)
                                        activity_detail.start_date = availableDate.shift();
                                }
                            }else{
                                while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                    var d = activityStartDate;
                                    d.setDate(activityStartDate.getDate() + recurringFrequency)

                                    if(d>=currentDate){ // Get Only current and Future dates
                                        var dt = moment(d).format("x");
                                        var dt2 = moment(d, "YYYY-MM-DD HH:mm:ss")
                                        var startDayName = dt2.format('dddd');
                                        if(activity_detail.weekday && activity_detail.weekday.length && activity_detail.weekday.indexOf(startDayName)!= -1){
                                            availableDate.push(parseInt(dt));
                                        }
                                        else if(!activity_detail.weekday || !activity_detail.weekday.length){
                                            availableDate.push(parseInt(dt));
                                        }
                                    }
                                }
                                if(availableDate && availableDate.length)
                                    activity_detail.start_date = availableDate.shift(); 
                            }                            
                        }else if(recurrence=="MONTHLY"){
                            while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                var d = activityStartDate;
                                d.setMonth(activityStartDate.getMonth() + recurringFrequency)
                                if(d>=currentDate){ // Get Only current and Future dates
                                    var dt = moment(d, "YYYY-MM-DD").format("x");
                                    availableDate.push(parseInt(dt));
                                }
                            }
                            if(availableDate && availableDate.length)
                                activity_detail.start_date = availableDate.shift();                            
                        }else if(recurrence=="YEARLY"){
                            while(activityStartDate<activityEndDate){ // Get All dates Activity StartDate <= Activity End Date
                                var d = activityStartDate;
                                d.setFullYear(activityStartDate.getFullYear() + recurringFrequency)
                                if(d>=currentDate){ // Get Only current and Future dates
                                    var dt = moment(d, "YYYY-MM-DD").format("x");
                                    availableDate.push(parseInt(dt));
                                }
                            }
                            if(availableDate && availableDate.length)
                                activity_detail.start_date = availableDate.shift();
                        }
                        // console.log("availableDate", availableDate)
                        console.log("Recurring Activity == Actual Start Date", new Date(activity_detail.start_date) )
                        console.log("Recurring Activity == current Date", currentDate )
                    }else{
                        activity_detail.start_date = currentDate.getTime();
                    }
                }else if( activity_detail.activity_nature=='1' && activityStartDate < currentDate && currentDate <= activityEndDate){
                    console.log("Simple Activity == Actual Start Date", new Date(activity_detail.start_date) )
                    console.log("Simple Activity == current Date", currentDate )
                    activity_detail.start_date = currentDate.getTime();
                }


                var _saveActivityViews = async function(){
                    var ActivityView = helper.getModel("activity_view");
                    let alreadyActivityViewed = await ActivityView.findOne({user_id: req.userinfo.user._id, activity_id: activity_detail._id });
                    if(alreadyActivityViewed){
                        // let data = await alreadyActivityViewed.save();
                        // return data;
                        return alreadyActivityViewed;
                    }else{
                        const activityViewData = {
                            activity_id: activity_detail._id,
                            user_id: req.userinfo.user._id,
                            host_id: activity_detail.user_id,
                            view_date: (new Date()).getTime()
                        }

                        var newActivityView = new ActivityView(activityViewData);
                        activityViewSave = await newActivityView.save();
                        return activityViewSave;
                    }
                }

                var similarActivities = await ActivitySchedule
                                            .find({ _id: { $nin: activity_detail._id }, "activity_category" : { $in: activity_detail.activity_category } } )
                                            .sort({"created_at":-1})
                if(req.userinfo.user && req.userinfo.user._id ){
                   var savedData = await _saveActivityViews();
                   var user_detail = await User.findOne({_id: req.userinfo.user._id});
                   res.render('common/single-activity', {
                        title: 'Punjab Trading Company Product Detail',
                        userinfo: req.userinfo,
                        activity_detail: activity_detail,
                        user_detail: user_detail,
                        similarActivities: similarActivities,
                        avgRating: avgRating.shift(),
                        currentDateTime: currentDate.getTime(),
                        error: false
                    });
                }else{
                    res.render('common/single-activity', {
                        title: 'Punjab Trading Company Product Detail',
                        userinfo: req.userinfo,
                        activity_detail: activity_detail,
                        user_detail: {},
                        similarActivities: similarActivities,
                        avgRating: avgRating.shift(),
                        currentDateTime: currentDate.getTime(),
                        error: false
                    });
                }
            }
        })
    });

    var calculateStateTax = async function(linesArray, userInfo){
        var Avatax = require('avatax');
        // resolve configuration and credentials
        const avataxConfig = {
            appName: process.env.APP_NAME,
            environment: 'production',
            machineName: process.env.MACHINE_NAME
        };

        const creds = {
          username: process.env.AVATAX_USERNAME,
          password: process.env.AVATAX_PASSWORD,
          accountId: process.env.AVATAX_ACCOUNTID,
          licenseKey: process.env.AVATAX_LICENSEKEY
        };

        var client = new Avatax(avataxConfig).withSecurity(creds);
        var orderDate = new Date().toJSON().substr(0, 10);

        const taxDocument = {
          type: 'SalesInvoice',
          companyCode: 'DEFAULT',
          date: orderDate,
          customerCode: userInfo.email,
          purchaseOrderNo: orderDate+'-001',
          addresses: {
            SingleLocation: {
              line1: userInfo.address,
              city: userInfo.city,
              region: userInfo.state,
              country: userInfo.country,
              postalCode: userInfo.zip
            }
          },
          lines: linesArray,
          commit: true,
          currencyCode: 'USD',
          description: 'Punjab Trading Company Order'
        }

        return client.createTransaction({ model: taxDocument })
          .then(result => {
            // response tax document
            return result;
        }).catch((e) => {
            // Handle the error!
            console.log("credentials === ", creds)
            console.log("avataxConfig ===", avataxConfig)
            console.log("avalara Tax Error === ", e.message);
            console.error("avalara Tax error === ", e.code);
            return { errorCode: e.code }
        });
    }

    router.get('/cart', async function(req, res, next) {

        if(req.userinfo.user){
            try {
                var Cart = helper.getModel("cart");
                var ActivitySchedule = helper.getModel("activity");
                var User = helper.getModel("user");
                let cart = await Cart
                            .findOne({user_id: req.userinfo.user._id})
                            .populate({
                                path: "items.activityId",
                                select: "name image amount short_name slug description user_id start_date end_date",
                                populate: {
                                   path: 'user_id',
                                   select: "name",
                                 } 
                            });

                var userInfo = await User.findOne({_id: req.userinfo.user._id});
                var stateTax = { totalTax: 0 };
                var paymentOption = "PAYPAL";
console.log(cart);
                if(cart){

                    var linesArray = [];
                    cart.items.forEach(function(c, ind){
                        var obj = {};
                        obj.number = ind;
                        obj.quantity = c.quantity;
                        obj.amount = c.total;
                        obj.description = c?.activityId?.name;
                        linesArray.push(obj);
                    })
                    
                    if(linesArray && linesArray.length && userInfo.address && userInfo.city && userInfo.state && userInfo.zip){
                        stateTax = await calculateStateTax(linesArray, userInfo);
                        if(stateTax.errorCode){
                            return res.render('error', {
                                title: 'Punjab Trading Company Checkout',
                                error: true
                            });
                        }
                        console.log("Calculated stateTax === ", stateTax.totalTax)
                    }
                    if(cart.items && cart.items.length==1 && cart.items[0]['howItWorks']=="book_now")
                        paymentOption = "NEXT_CHECKOUT";

                    cart.items = cart.items.map(e => {
                        if(e.howItWorks=="book_now"){
                            var start = e.booking_date.toJSON().substr(0, 10);
                            var time = e.timeSlot.split(' ');
                            if(time[1]=="pm")
                                var newtime = 12+parseInt(time[0]) + ":00";
                            else
                            var newtime = time[0] + ":00";

                            var newdate = start + "T" + newtime;
                            e.timezone = parseFloat(e.timezone); // Day Light Saving
                            var bookingDate = new Date(newdate).getTime() - ( parseFloat(e.timezone) * 60 * 60 * 1000 ) // Convert to UTC
                            var cDate = new Date().getTime();
                            // Checkout URL to purchase 
                            e.checkoutUrl = '/checkout?selectedDate='+start+'&timeSlots='+e.timeSlot+'&activity_id='+e.activityId._id.toString()+'&amount='+e.price+'&quantity='+e.quantity;
                            console.log("Booking Time UTC === ", bookingDate)
                            if(bookingDate<cDate){
                                e.bookingExpired = 1;
                                // If booking date is expired then change change checkout URL to activity detail page so that user can select date again
                                e.checkoutUrl = `/activity-detail/${e.activityId.slug}`
                            }
                        }
                        return e;
                    })

                    res.render('common/cart', {
                        title: 'Punjab Trading Company Cart',
                        userinfo: req.userinfo,
                        cart_detail: cart,
                        stateTax: stateTax,
                        paymentOption: paymentOption,
                        error: false
                    });   
                }else{
                    res.render('common/cart', {
                        title: 'Punjab Trading Company Cart',
                        userinfo: req.userinfo,
                        cart_detail: {},
                        stateTax: stateTax,
                        paymentOption: paymentOption,
                        error: false
                    });
                }
            }catch (err) {
                console.log("Cart Error === ", err)
                req.flash("error_messages", "Something Went Wrong, please try again: "+ err);
                return res.redirect("/");
            }
        }else{
            res.render('common/cart', {
                title: 'Punjab Trading Company Cart',
                userinfo: req.userinfo,
                cart_detail: {},
                stateTax: {},
                error: false
            });
        }
    });

    router.get('/booking-history', function(req, res, next) {
        res.render('vendor/booking-history', {
            title: 'Punjab Trading Company Bookings',
            userinfo: req.userinfo,
            error: false
        });
    });

    router.post('/create_booking', async function(req, res, next) {

        if(!req.userinfo.user){           
            let checkoutURL = config.base_url+'activity-detail/'+req.body.activityUrl;
            return res.redirect("/login?ref="+req.body.activityUrl);
        }
        var Cart = helper.getModel("cart");
        var ActivitySchedule = helper.getModel("activity");
        const activityId = req.body.activity_id;
        var host_id = req.body.host_id;
        const quantity = Number.parseInt(req.body.quantity);

        try {
            let cart = await Cart.findOne({user_id: req.userinfo.user._id});
            let activityDetails = await ActivitySchedule.findOne({_id: activityId});

            if (!activityDetails) {
                req.flash("error_messages", "Product Not Found.");
                return res.redirect(req.header("Referer"));
                // return res.status(500).json({
                //     type: "Not Found",
                //     msg: "Invalid request"
                // })
            }
            //--If Cart Exists ----
            if (cart) {
                //---- check if index exists ----
                const indexFound = cart.items.findIndex(item => item.activityId.toString() == activityId);
                console.log("indexFound", indexFound)
                //------this removes an item from the the cart if the quantity is set to zero,We can use this method to remove an item from the list  -------
                if (indexFound !== -1 && quantity <= 0) {
                    cart.items.splice(indexFound, 1);
                    if (cart.items.length == 0) {
                        cart.subTotal = 0;
                    } else {
                        cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                    }
                }
                //----------check if product exist,just add the previous quantity with the new quantity and update the total price-------
                else if (indexFound !== -1) {
                    // cart.items[indexFound].quantity = cart.items[indexFound].quantity + quantity;
                    cart.items[indexFound].quantity = quantity;
                    cart.items[indexFound].total = cart.items[indexFound].quantity * activityDetails.amount;
                    cart.items[indexFound].price = activityDetails.amount
                    cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                }
                //----Check if Quantity is Greater than 0 then add item to items Array ----
                else if (quantity > 0) {
                    cart.items.push({
                        activityId: activityId,
                        hostId: host_id,
                        quantity: quantity,
                        price: activityDetails.amount,
                        total: parseFloat(activityDetails.amount * quantity)
                    })
                    cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                }
                //----if quantity of price is 0 throw the error -------
                else {
                    req.flash("error_messages", "Invalid request.");
                    return res.redirect(req.header("Referer"));

                    // return res.status(400).json({
                    //     type: "Invalid",
                    //     msg: "Invalid request"
                    // })
                }
                let data = await cart.save();
                // res.status(200).json({
                //     type: "success",
                //     mgs: "Process Successful",
                //     data: data
                // })
                req.flash("success_messages", '"'+ activityDetails.name +'"' +' has been added to your cart.');
                return res.redirect("/cart");
            }
            //------------ if there is no user with a cart...it creates a new cart and then adds the item to the cart that has been created------------
            else {
                const cartData = {
                    items: [{
                        activityId: activityId,
                        hostId: host_id,
                        quantity: quantity,
                        total: parseFloat(activityDetails.amount * quantity),
                        price: activityDetails.amount
                    }],
                    subTotal: parseFloat(activityDetails.amount * quantity),
                    user_id: req.userinfo.user._id
                }
                var newCart = new Cart(cartData);
                cartSave = await newCart.save();
                // let data = await cart.save();
                // res.json(cartSave);
                // return;
                req.flash("success_messages", '"'+ activityDetails.name +'"' +' has been added to your cart.');
                return res.redirect("/cart");
            }
        } catch (err) {
            console.log("Err", err)
            req.flash("error_messages", "Something Went Wrong, please try again: "+ err);
            return res.redirect("/cart");
            // console.log(err)
            // res.status(400).json({
            //     type: "Invalid",
            //     msg: "Something Went Wrong",
            //     err: err
            // })
        }
    });

    router.post('/create_wishList', async function(req, res, next) {
        if(!req.userinfo.user){           
            let checkoutURL = config.base_url+'activity-detail/'+req.body.activityUrl;
            return res.redirect("/login?ref="+req.body.activityUrl);
        }
        var Wishlist = helper.getModel("wishlist");
        const activityId = req.body.activity_id;
        const user_id = req.body.user_id;

        try {
            let wishlListData = await Wishlist.findOne({user_id: user_id,activity_id:activityId});
          
            if (!wishlListData || wishlListData==null) {
                const WishlistTableData = {
                        activity_id: activityId,
                        user_id: user_id,
                    }
                var newWishList = new Wishlist(WishlistTableData);
                await newWishList.save();
                return res.json({
                    success: true,
                    status:"added",
                    message: "Product has been added to your wishlist."
                });
            }else{
                await Wishlist.deleteOne({
                    _id: wishlListData._id
                });
                return res.json({
                    success: true,
                    status:"deleted",
                    message: "Product has been removed from your wishlist."
                });
            }
          
        } catch (err) {
            console.log("Err", err)
            req.flash("error_messages", "Something Went Wrong, please try again: "+ err);
            return res.redirect("/wishlist");
        }
    });

    var _updateBookableActivityIntoCart = async function(ActivitySchedule, posted_data, userId) {
        if(!userId){
            return false;
        }
        var Cart = helper.getModel("cart");
        var activityId = posted_data.activity_id;
        var host_id = posted_data.host_id;
        var quantity = Number.parseInt(posted_data.quantity);

        try {
            let cart = await Cart.findOne({user_id: userId});
            let activityDetails = await ActivitySchedule.findOne({_id: activityId});

            if (!activityDetails) {

                return {
                    type: "Not Found",
                    msg: "Invalid request"
                }
            }
            //--If Cart Exists ----
            if (cart) {
                //---- check if index exists ----
                const indexFound = cart.items.findIndex(item => item.activityId.toString() == activityId);
                console.log("indexFound", indexFound)
                //------this removes an item from the the cart if the quantity is set to zero,We can use this method to remove an item from the list  -------
                if (indexFound !== -1 && quantity <= 0) {
                    cart.items.splice(indexFound, 1);
                    if (cart.items.length == 0) {
                        cart.subTotal = 0;
                    } else {
                        cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                    }
                }
                //----------check if product exist,just add the previous quantity with the new quantity and update the total price-------
                else if (indexFound !== -1) {
                    // cart.items[indexFound].quantity = cart.items[indexFound].quantity + quantity;
                    cart.items[indexFound].quantity = quantity;
                    cart.items[indexFound].total = cart.items[indexFound].quantity * activityDetails.amount;
                    cart.items[indexFound].price = activityDetails.amount
                    if(posted_data.booking_date)
                        cart.items[indexFound].booking_date = new Date(posted_data.booking_date);
                    cart.items[indexFound].timeSlot = posted_data.timeSlot || "";
                    cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                }
                //----Check if Quantity is Greater than 0 then add item to items Array ----
                else if (quantity > 0) {
                    var itemObject = {
                        activityId: activityId,
                        hostId: host_id,
                        howItWorks: posted_data.howItWorks,
                        quantity: quantity,
                        timeSlot: posted_data.timeSlot || "",
                        timezone: posted_data.timezone || "",
                        price: activityDetails.amount,
                        total: parseFloat(activityDetails.amount * quantity)
                    }
                    if(posted_data.booking_date)
                        itemObject.booking_date = new Date(posted_data.booking_date);

                    cart.items.push(itemObject)
                    cart.subTotal = cart.items.map(item => item.total).reduce((acc, next) => acc + next);
                }
                //----if quantity of price is 0 throw the error -------
                else {

                    return {
                        type: "Invalid",
                        msg: "Invalid request"
                    }
                }
                let data = await cart.save();
                return {
                    type: "success",
                    msg: "Process Successful",
                    data: data
                }
            }
            //------------ if there is no user with a cart...it creates a new cart and then adds the item to the cart that has been created------------
            else {
                var itemObject = {
                    activityId: activityId,
                    hostId: host_id,
                    howItWorks: posted_data.howItWorks,
                    quantity: quantity,
                    timeSlot: posted_data.timeSlot || "",
                    timezone: posted_data.timezone || "",
                    total: parseFloat(activityDetails.amount * quantity),
                    price: activityDetails.amount
                }
                if(posted_data.booking_date)
                    itemObject.booking_date = new Date(posted_data.booking_date);

                const cartData = {
                    items: [ itemObject ],
                    subTotal: parseFloat(activityDetails.amount * quantity),
                    user_id: userId
                }
                var newCart = new Cart(cartData);
                cartSave = await newCart.save();
                return {
                    type: "success",
                    msg: "Process Successful",
                    data: cartSave
                }
            }
        } catch (err) {
            console.log("Err in update cart === ", err)
            return {
                type: "error",
                msg: "Something Went Wrong, please try again: "+ err,
            }
        }
    }

    router.get('/checkout', async function (req, res, next) {
        try {
            var selectedDate = req.query.selectedDate;
            var timeSlots = req.query.timeSlots;
            var activity_id = req.query.activity_id;
            var quantity = parseInt(req.query.quantity) || 1;
    
            let checkoutURL = config.base_url + 'checkout?activity_id=' + activity_id + '&quantity=' + quantity;
    
            // Prevent crash if not logged in
            if (!req.userinfo || !req.userinfo.user) {
                return res.redirect("/login?redirect_url=" + checkoutURL);
            }
    
            var userId = req.userinfo.user._id;
    
            const Activity = helper.getModel("activity");
            const Cart = helper.getModel("cart");
            const User = helper.getModel("user");
            const Coupon = helper.getModel("coupon");
    
            // Get user info
            const userInfo = await User.findById(userId);
            let addressFilled = false;
            let stateTax = { totalTax: 0 };
    
            if (userInfo && userInfo.address && userInfo.city && userInfo.state && userInfo.zip) {
                addressFilled = true;
            }
    
            // Get cart
            let cart = await Cart.findOne({ user_id: userId })
                .populate({
                    path: "items.activityId",
                    select: "name short_name image amount slug description user_id start_date end_date shipping_amount",
                    populate: {
                        path: 'user_id',
                        select: "name"
                    }
                });
    
            if (!cart || !cart.items || cart.items.length === 0) {
                return res.render('error', {
                    title: 'Punjab Trading Company Checkout',
                    error: true
                });
            }
    
            let subTotal = 0;
            let shippingAmount = 0;
            let grandTotal = 0;
            let activityDetailForBooking = null;
            let linesArray = [];
    
            // IMPORTANT: use for...of instead of forEach
            for (const [index, item] of cart.items.entries()) {
    
                if (!item.activityId) continue;
    
                const activityDetail = await Activity.findById(item.activityId._id);
    
                if (!activityDetail) continue;
    
                activityDetailForBooking = activityDetail;
    
                const activityAmount = activityDetail.amount || 0;
                const itemTotal = activityAmount * item.quantity;
    
                subTotal += itemTotal;
                shippingAmount += activityDetail.shipping_amount || 0;
    
                linesArray.push({
                    number: index + 1,
                    quantity: item.quantity,
                    amount: itemTotal,
                    description: activityDetail.name
                });
            }
    
            // Calculate tax if address exists
            if (addressFilled && linesArray.length > 0) {
                stateTax = await calculateStateTax(linesArray, userInfo);
                if (stateTax.errorCode) {
                    return res.render('error', {
                        title: 'Punjab Trading Company Checkout',
                        error: true
                    });
                }
            }
    
            grandTotal = subTotal + (stateTax.totalTax || 0) + shippingAmount;
    
            // Check coupon safely
            let couponExists = null;
            if (activityDetailForBooking) {
                couponExists = await Coupon.findOne({
                    forActivity: { $in: [activityDetailForBooking._id] }
                });
            }
    
            const renderObj = {
                title: 'The Punjab Trading Company Checkout',
                cart_detail: cart,
                userinfo: req.userinfo,
                activityDetailForBooking: activityDetailForBooking,
                couponExists: couponExists,
                userProfile: userInfo,
                stateTax: stateTax,
                quantity: quantity,
                subTotal: subTotal,
                grandTotal: grandTotal,
                selectedDate: selectedDate,
                timeSlots: timeSlots,
                shippingAmount: shippingAmount,
                loggedinUserId: userId,
                checkoutURL: checkoutURL,
                addressFilled: addressFilled,
                error: false
            };
    
            res.render('common/checkout', renderObj);
    
        } catch (err) {
            console.error("Checkout Error:", err);
            res.render('error', {
                title: 'Punjab Trading Company Checkout',
                error: true
            });
        }
    });
    
    /**
        @@ Send Order Confirmation Email
    **/


    var sendOrderEmail = async function(Order, userInfo, orderId){
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var fs = require("fs");
        let orderInfo = await Order
                    .findOne({_id: orderId})
                    .populate({
                        path: "items.activityId",
                        select: "name image amount slug downloadableURL downloadableFile",
                        populate: {
                           path: 'user_id',
                           select: "name",
                         } 
                    });
        if(!orderInfo) return false;
        
        var EmailTemplate = helper.getModel("email-template");
        var emailResponse = await EmailTemplate.findOne({"name" : "order-confirmation"});

        var html_content = emailResponse.emailTemplate;

        // var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'order-confirmation.html'));

        var itemHTML = ``;
        if(orderInfo.items && orderInfo.items.length){
            orderInfo.items.forEach(function(item, ind){
                console.log("item", item)
                var imageURL = config.base_url+'images/no-image.png';
                if(item.activityId.image){
                    imageURL = config.base_url+'uploads/activity/'+item.activityId.image;
                }
                
                itemHTML+= `<tr style="font-size: 13px;border-bottom: 1px solid #ddd;"><td style="padding: 12px; text-align: center;"><img src="${imageURL}" width="100" style="width:100px;" alt="Punjab Trading Company"></td> <td style="padding: 12px;width:300px;">${item.activityId.name}</td> <td style="padding: 12px; text-align: center;">${item.quantity}</td> <td style="padding: 12px; text-align: center;">₹${item.price}</td> <td style="padding: 12px; text-align: center;">₹${item.total}</td></tr>`;
            })
        }


        html_content = (html_content + "").replace("{{ITEMS}}", itemHTML).replace(/{{ORDER_ID}}/gi, orderInfo.order_number).replace("{{PAYMENT_TYPE}}", orderInfo.payment_method).replace("{{NAME}}", userInfo.name).replace("{{TOTAL_AMOUNT}}", orderInfo.subTotal).replace("{{ORDER_TOTAL}}", orderInfo.order_total).replace("{{TAX_TOTAL}}", orderInfo.taxTotal).replace("{{DISCOUNT}}", orderInfo.discountPrice).replace("{{SHIPPING_TOTAL}}", orderInfo.shipping_total);
        
        
        // return html_content;

        // Send EMAIL
        var mailOptions = {
            from: '"Punjab Trading Company" <punjabtradco1999@gmail.com>',
            to: userInfo.email,
            subject: "Order Confirmation",
            text: 'Order Confirmation',
            html: html_content // html body
        };
        mailer.sendMail(mailOptions);
        return true;
    }

    var sendOrderEmailTwo = async function(Order, userInfo, orderId){
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var fs = require("fs");
        let orderInfo = await Order
                    .findOne({_id: orderId})
                    .populate({
                        path: "items.activityId",
                        select: "name image amount slug downloadableURL downloadableFile",
                        populate: {
                           path: 'user_id',
                           select: "name",
                         } 
                    });
        if(!orderInfo) return false;
        
        var EmailTemplate = helper.getModel("email-template");
        var emailResponse = await EmailTemplate.findOne({"name" : "order-confirmation"});

        var html_content = emailResponse.emailTemplate;

        // var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'order-confirmation.html'));

        var itemHTML = ``;
        if(orderInfo.items && orderInfo.items.length){
            orderInfo.items.forEach(function(item, ind){
                var imageURL = config.base_url+'images/no-image.png';
                if(item.activityId.image){
                    imageURL = config.base_url+'uploads/activity/'+item.activityId.image;
                }
                var downloadableURL = "";
                var downloadableFile = "";
                if(typeof item.activityId.downloadableURL!='undefined' && item.activityId.downloadableURL){
                    downloadableURL = '<span style="color: #1DA1F2;">Downlodable URL: </span> <span> <a href="'+item.activityId.downloadableURL+'">Click here</a></span>';
                }
                if(typeof item.activityId.downloadableFile!='undefined' && item.activityId.downloadableFile){
                    let downloadableFileURL = config.base_url+'uploads/activity/'+item.activityId.downloadableFile;
                    downloadableFile = '<span style="color: #1DA1F2;">Downlodable File: </span> <span> <a href="'+downloadableFileURL+'">Click here</a></span>';
                }
                itemHTML+= `<tr style="font-size: 13px;border-bottom: 1px solid #ddd;"><td style="padding: 12px; text-align: center;"><img src="${imageURL}" width="100" style="width:100px;" alt="Punjab Trading Company"></td><td style="padding: 12px; width:300px;"><b>${item.activityId.name}</b><br><br><span style="color: #1DA1F2;">Vendor: </span> <span>${item.activityId.user_id.name}</span><br><br>${downloadableURL}<br><br>${downloadableFile}</td><td style="padding: 12px; text-align: center; "><b>${item.price}</b></td><td style="padding: 12px; text-align: center; "><b>${item.total}</b></td></tr>`;
            })
        }

        html_content = (html_content + "").replace("{{ITEMS}}", itemHTML).replace(/{{ORDER_ID}}/gi, orderInfo.order_number).replace("{{PAYMENT_TYPE}}", orderInfo.payment_method).replace("{{NAME}}", userInfo.name).replace("{{TOTAL_AMOUNT}}", orderInfo.subTotal).replace("{{ORDER_TOTAL}}", orderInfo.order_total).replace("{{TAX_TOTAL}}", orderInfo.taxTotal);
        
        // Send EMAIL
        var mailOptions = {
            from: '"The Punjab Trading Company" <punjabtradco1999@gmail.com>',
            // to: userInfo.email,
            to: "chauhan.shivam190@gmail.com",
            subject: "Order Confirmation",
            text: 'Order Confirmation',
            html: html_content // html body
        };
        mailer.sendMail(mailOptions);
        return true;
    }

    /**
        @@ Send Booking Confirmation Email to Host/Customer
    **/

    var sendBookingEmail = async function(bookingInfo, userInfo){
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var fs = require("fs");
        
        if(!bookingInfo) return false;

        let hostInfo = await User.findOne({_id: bookingInfo.host_id});
        
        var EmailTemplate = helper.getModel("email-template");
        var emailResponse = await EmailTemplate.findOne({"name" : "booking-confirmation"});
        var html_content = emailResponse.emailTemplate;

        // var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'booking-confirmation.html'));
        
        var timezoneName = '';
        var activityType = '';

        if(bookingInfo.activity_type==1){
            activityType = "Virtual"
        }else if(bookingInfo.activity_type==2){
            activityType = "In-Person"
        }else if(bookingInfo.activity_type==3){
            activityType = "Downloadable"
        }

        if(bookingInfo.timezone==-8.0){
            timezoneName = "PST";
        }else if(bookingInfo.timezone==-7.0){
            timezoneName = "MST";
        }else if(bookingInfo.timezone==-6.0){
            timezoneName = "CST";
        }else if(bookingInfo.timezone==-5.0){
            timezoneName = "EST";
        }

        // Create JITSI Chat Token
        var tokenData = {
          "context": {
            "user": {
              "avatar": `${config.base_url}uploads/users/${hostInfo.image}`,
              "name": userInfo.name,
              "email": userInfo.email
            }
          },
          "aud": "call.tasks2me.com",
          "iss": "jitsim33t",
          "sub": "call.tasks2me.com",
          "room": bookingInfo.activity_slug
        };


        // Create JITSI Chat Token
        var tokenDataForHost = {
          "context": {
            "user": {
              "avatar": `${config.base_url}uploads/users/${hostInfo.image}`,
              "name": hostInfo.name,
              "email": hostInfo.email
            }
          },
          "aud": "call.tasks2me.com",
          "iss": "jitsim33t",
          "sub": "call.tasks2me.com",
          "room": bookingInfo.activity_slug
        };

        // var token = jwt.sign(tokenData, "jitsim33t");
        // var videoChatURL = `${config.JITSI_BASEURL}/${bookingInfo.activity_slug}?jwt=${token}`;
        var videoChatURL = `${config.JITSI_BASEURL}/${bookingInfo.activity_slug}#userInfo.displayName="${userInfo.name}"`;

        // Create Token For Host
        // var tokenForHost = jwt.sign(tokenDataForHost, "jitsim33t");

        var videoChatURLForHost = `${config.JITSI_BASEURL}/${bookingInfo.activity_slug}#userInfo.displayName="${hostInfo.name}"`;

        // var videoChatURLForHost = `${config.JITSI_BASEURL}/${bookingInfo.activity_slug}?jwt=${tokenForHost}`;

        var startSessionLinkForCustomer = "Please contact to Host";
        var startSessionLinkForHost = "Your Subscription plan does not support this feature. Please contact Punjab Trading Company Support";

        if(hostInfo.subscriptionPlanId=="P-2AR75963L3129274UMEI2S2Q" && hostInfo.subscriptionPlanStatus==1){
            startSessionLinkForCustomer = `<a title="Join your session" href='${videoChatURL}' target="_blank" style="font-family: 'Open Sans', Arial, Helvetica, sans-serif;color: #00ccff;">Join Session</a>`;
            startSessionLinkForHost = `<a title="Start your session" href='${videoChatURLForHost}' target="_blank" style="font-family: 'Open Sans', Arial, Helvetica, sans-serif;color: #00ccff;">Start Session</a>`;
        }

        var imageURL = config.base_url+'images/no-image.png';
        if(bookingInfo.activity_image && typeof bookingInfo.activity_image!='undefined'){
            imageURL = config.base_url+'uploads/activity/'+bookingInfo.activity_image;
        }

        var activityImage = `<img src="${imageURL}" width="80" height="80" style="display: block;width: 80px;height: 80px;font-family: 'Open Sans', Arial, Helvetica, sans-serif;" alt="activity-image">`;

        let html_content_for_customer = (html_content + "").replace("{{ACTIVITY_IMAGE}}", activityImage).replace("{{BOOKING_STARTS}}", bookingInfo.booking_date.toJSON().substr(0, 10)).replace(/{{BOOKING_START_TIME}}/gi, bookingInfo.timeSlot).replace("{{NAME}}", bookingInfo.activity_name).replace("{{TOTAL_AMOUNT}}", bookingInfo.total_amount).replace("{{TIMEZONE}}", timezoneName).replace("{{ACTIVITY_TYPE}}", activityType).replace("{{BOOKING_ID}}", bookingInfo.booking_id).replace(/{{LIVE_SESSION_URL}}/gi, startSessionLinkForCustomer);

        let html_content_for_host = (html_content + "").replace("{{ACTIVITY_IMAGE}}", activityImage).replace("{{BOOKING_STARTS}}", bookingInfo.booking_date.toJSON().substr(0, 10)).replace(/{{BOOKING_START_TIME}}/gi, bookingInfo.timeSlot).replace("{{NAME}}", bookingInfo.activity_name).replace("{{TOTAL_AMOUNT}}", bookingInfo.total_amount).replace("{{TIMEZONE}}", timezoneName).replace("{{ACTIVITY_TYPE}}", activityType).replace("{{BOOKING_ID}}", bookingInfo.booking_id).replace(/{{LIVE_SESSION_URL}}/gi, startSessionLinkForHost);
        
        // Send EMAIL
        var mailOptions = {
            from: 'punjabtradco1999@gmail.com',
            to: userInfo.email,
            subject: "Booking Confirmation for Booking Id #"+ bookingInfo.booking_id,
            text: 'Booking Confirmation',
            html: html_content_for_customer // html body
        };

        // Send EMAIL to Host
        var mailOptionsForHost = {
            from: 'punjabtradco1999@gmail.com',
            to: hostInfo.email,
            subject: "New Booking for "+bookingInfo.activity_name+" Booking Id #"+ bookingInfo.booking_id,
            text: 'Booking Confirmation',
            html: html_content_for_host // html body
        };

        mailer.sendMail(mailOptions);
        mailer.sendMail(mailOptionsForHost);
        console.log("SEND BOOKING CONFIRMATION EMAIL TO CUSTOMER == ", userInfo.email);
        console.log("SEND BOOKING CONFIRMATION EMAIL TO HOST == ", hostInfo.email);
        return true;
    }

    router.get("/send_order_email", async function(req, res, next){
        console.log("Shivam")
        var Order = helper.getModel("order");
        var User = helper.getModel("user");
        var html = await sendOrderEmail(Order, req.userinfo.user, "65804281b14817e850bd200c");
        console.log("html", html)
        res.send(html);
    })

    var updateCustomerRewards = async function(userInfo, orderAmount){
        try {
            var User = helper.getModel("user");
            var customerDetail = await User.findOne({_id: userInfo._id});

            var birthdayRewardPoints = 0;
            var dateString = customerDetail.birthdate;
            var today = new Date();
            var birthDate = new Date(dateString);
            // Get Birthday Rewards
            if( birthDate.getMonth() == today.getMonth() && birthDate.getDate() == today.getDate() ){
                birthdayRewardPoints = 10;
            }
            console.log("birthdayRewardPoints", birthdayRewardPoints)
            var prevRewardPoints = customerDetail.rewardPoints || 0;
            var CurrentRewards = Number(orderAmount)/10;
            var totalRewardPoints = CurrentRewards + prevRewardPoints + birthdayRewardPoints;

            console.log("totalRewardPoints", totalRewardPoints)

            var updatedCustomerReward = await User.findOneAndUpdate({ _id: userInfo._id},{ $set:{ rewardPoints: totalRewardPoints} },{ new: true });
            return updatedCustomerReward;
        }catch (error) {
            console.log("Update Customer Reward Points Error == ", error)
           return error;
       }
    }

    var request = require('request');

    // Add your credentials:

    // Add your client ID and secret

    var CLIENT = process.env.PAYPAL_API_KEY;

    var SECRET = process.env.PAYPAL_SECRET_KEY;

    var PAYPAL_API = "https://"+process.env.PAYPAL_API_END_POINT;

    router.post('/create-payment/', async function(req, res){

        try {
            var totalAmount = parseFloat(req.body.cart_total);
            console.log("totalAmount for Payment == ", totalAmount)

            var User = helper.getModel("user");
            var userInfo = await User.findOne({_id: req.userinfo.user._id});
            if(!userInfo.address || !userInfo.city || !userInfo.state || !userInfo.zip ){
                return res.sendStatus(400);
            }
            // 2. Call /v1/payments/payment to set up the payment

            request.post(PAYPAL_API + '/v1/payments/payment',

            {

              auth:

              {

                user: CLIENT,

                pass: SECRET

              },

              body:

              {

                intent: 'sale',

                payer:

                {

                  payment_method: 'paypal'

                },

                transactions: [

                {

                  amount:

                  {

                    total: totalAmount,

                    currency: 'USD'

                  },
                  "description": "Activity payment.",

                }],

                redirect_urls:

                {

                  return_url: config.base_url,

                  cancel_url: config.base_url

                }

              },

              json: true

            }, function(err, response)

            {

              if (err)

              {

                console.error(err);

                return res.sendStatus(500);

              }

              console.log("Paypal Checkout Response === ", response.body)

              // 3. Return the payment ID to the client

              res.json(

              {

                id: response.body.id

              });

            });
        }catch (error) {
            return res.sendStatus(500);
       }

    })

    // Execute the payment:

    // 1. Set up a URL to handle requests from the PayPal button.

    router.post('/execute-payment/', async function(req, res){

        // 2. Get the payment ID and the payer ID from the request body.

        var paymentID = req.body.paymentID;

        var payerID = req.body.payerID;

        var totalAmount = req.body.totalAmount;
        var subTotal = req.body.subTotal;
        var taxTotal = req.body.taxTotal;
        var discountPrice = req.body.discountPrice;

        // 3. Call /v1/payments/payment/PAY-XXX/execute to finalize the payment.

        request.post(PAYPAL_API + '/v1/payments/payment/' + paymentID +

          '/execute',

          {

            auth:

            {

              user: CLIENT,

              pass: SECRET

            },

            body:

            {

              payer_id: payerID,

              transactions: [

              {

                amount:

                {

                  total: totalAmount,

                  currency: 'USD'

                }

              }]

            },

            json: true

          },

          async function(err, response)

          {

            if (err)

            {

                console.error(err);

                // return res.sendStatus(500);
                res.json({
                    status: 'error',
                    responseCode: 0,
                    error: true,
                    "message": err
                });
                return res.end();

            }

            // 4. Return a success response to the client
            if(response.statusCode==200){
                var Cart = helper.getModel("cart");
                var Order = helper.getModel("order");
                var User = helper.getModel("user");

                let cart = await Cart.findOne({user_id: req.userinfo.user._id});
                // let latestOrder = await Order.findOne({}).sort({"created_at":-1});
                // if(latestOrder){
                //     latestOrderNumber = latestOrder.order_number;
                // }else{
                //     latestOrderNumber = new Date().getTime();
                // }

                var orderData = {};
                orderData.user_id = req.userinfo.user._id;
                orderData.items = cart.items;
                orderData.order_total = totalAmount;
                orderData.subTotal = cart.subTotal;
                orderData.taxTotal = taxTotal;
                orderData.discountPrice = discountPrice;
                orderData.payment = response.body;
                orderData.shipping_address = response.body.payer.payer_info.shipping_address;
                // orderData.order_number = "OD"+(parseInt(latestOrderNumber) + randomNumber(1, 10));
                orderData.order_number = "OD"+new Date().getTime()+""+ randomNumber(1, 10);
                orderData.payment_method = "paypal";
                orderData.status = 1;//COMPLETED
                orderData.how_it_works_options = "add_to_cart";
                var newOrder = new Order(orderData);
                var orderSave = await newOrder.save(); // Save New Order
                            
                // Update Customer Reward Points
                var updatedRewards = await updateCustomerRewards(req.userinfo.user, totalAmount);
                /** Send Order Confirmation Email to Customer **/
                var sendEmailResponse = await sendOrderEmail(Order, req.userinfo.user, orderSave._id);
                console.log("SEND ORDER CONFIRMATION EMAIL TO CUSTOMER == ", req.userinfo.user.email);
                var host_detail = await User.findOne({_id: cart.items[0].hostId});
                var sendEmailResponseHost = await sendOrderEmail(Order, host_detail, orderSave._id);
                console.log("SEND ORDER CONFIRMATION EMAIL TO HOST == ", host_detail.email);
                var removedCart = await Cart.findOneAndRemove({user_id: req.userinfo.user._id});
                res.json({
                    status: 'success',
                    responseCode: 1,
                    error: false,
                    response: response
                });
            }else{
                res.json({
                    status: 'error',
                    responseCode: 0,
                    error: true,
                    response: response
                });
            }

          });

    })

    var randomNumber = function(min, max){
        return Math.floor(Math.random() * (max - min) + min);
    }
    
    /**
        Payment Function to Execute Calendar Booking Payment
    **/

    router.post('/execute-booking-payment/', async function(req, res){

        // 2. Get the payment ID and the payer ID from the request body.

        var paymentID = req.body.paymentID;

        var payerID = req.body.payerID;
        var quantity = req.body.quantity;
        var activityAmount = req.body.activityAmount;
        var totalAmount = req.body.totalAmount;
        var taxTotal = req.body.taxTotal;
        var subTotal = req.body.subTotal;
        var discountPrice = req.body.discountPrice;
        var shippingAmount = req.body.shippingAmount || 0;
        var hostId = req.body.hostId;
        var activityId = req.body.activityId;
        var booking_date = req.body.selectedDate;
        var timeSlots = req.body.timeSlots;
        var timeSlot = req.body.timeSlot;
        var timezone = req.body.timezone;
        var activity_type = req.body.activity_type;
        var activity_name = req.body.activity_name || '';
        var activity_slug = req.body.activity_slug || ""
        var shippingName = req.body.shippingName || ""
        var companyName = req.body.companyName || ""
        var country = req.body.country || ""
        var address = req.body.address || ""
        var city = req.body.city || ""
        var state = req.body.state || ""
        var zip = req.body.zip || ""

        // 3. Call /v1/payments/payment/PAY-XXX/execute to finalize the payment.

        request.post(PAYPAL_API + '/v1/payments/payment/' + paymentID +

        '/execute',

        {

            auth:

            {

                user: CLIENT,

                pass: SECRET

            },

            body:

            {
                payer_id: payerID,

                transactions: [

                {
                    amount:
                    {
                        total: totalAmount,
                        currency: 'USD'
                    }

                }]

            },

            json: true

        },

        async function(err, response)

        {

            if (err)

            {

                console.error(err);

                // return res.sendStatus(500);
                res.json({
                    status: 'error',
                    responseCode: 0,
                    error: true,
                    "message": err
                });
                return res.end();

            }

            // 4. Return a success response to the client
            if(response.statusCode==200){
                var Booking = helper.getModel("booking");
                var Order = helper.getModel("order");
                var Activity = helper.getModel("activity");
                var activity_detail = await Activity.findOne({_id: activityId}, {"image": 1});
                // let latestOrder = await Order.findOne({}).sort({"created_at":-1});

                // if(latestOrder){
                //     latestOrderNumber = latestOrder.order_number;
                // }else{
                //     latestOrderNumber = new Date().getTime();
                // }
                // Create New Order
                var orderData = {};
                orderData.user_id = req.userinfo.user._id;
                var items = [{
                    activityId: activityId,
                    hostId: hostId,
                    quantity: quantity,
                    price: activityAmount,
                    total: subTotal // Price * Quantity
                }];
                orderData.items = items;
                orderData.taxTotal = taxTotal;
                orderData.subTotal = subTotal;
                orderData.order_total = totalAmount;
                orderData.discountPrice = discountPrice;
                orderData.shipping_total = shippingAmount;
                orderData.payment = response.body;
                orderData.shipping_address = { "recipient_name": shippingName, "line1": address, "city": city, "state": state, "postal_code": zip, "country_code": country };
                orderData.order_number = "OD"+new Date().getTime()+""+ randomNumber(1, 10);
                orderData.payment_method = "paypal";
                orderData.status = 1;//COMPLETED
                orderData.how_it_works_options = "book_now";
                var newOrder = new Order(orderData);
                var orderSave = await newOrder.save();

                // Update Customer Reward Points
                var updatedRewards = await updateCustomerRewards(req.userinfo.user, totalAmount);

                /** Send Order Confirmation Email to Customer **/
                var sendEmailResponse = await sendOrderEmail(Order, req.userinfo.user, orderSave._id);
                console.log("SEND ORDER CONFIRMATION EMAIL TO CUSTOMER == ", req.userinfo.user.email);
                var User = helper.getModel("user");
                var host_detail = await User.findOne({_id: hostId});
                /** Send Order Confirmation Email to Host **/
                var sendEmailResponseHost = await sendOrderEmail(Order, host_detail, orderSave._id);
                console.log("SEND ORDER CONFIRMATION EMAIL TO HOST == ", host_detail.email);
                

                // Create New Booking
                var bookingData = {};
                bookingData.user_id = req.userinfo.user._id;
                bookingData.host_id = hostId;
                bookingData.activity_id = activityId;
                bookingData.activity_name = activity_name;
                bookingData.activity_slug = activity_slug;
                bookingData.order_id = orderSave._id;
                bookingData.booking_price = activityAmount;
                bookingData.quantity = quantity;
                bookingData.total_amount = subTotal;
                bookingData.booking_id = "BK"+new Date().getTime()+""+ randomNumber(1, 10);
                bookingData.booking_date = new Date(booking_date);
                bookingData.timeSlot = timeSlot;
                bookingData.activity_type = activity_type;
                bookingData.timezone = timezone;
                bookingData.payment_status = 1;
                bookingData.payment_mode = "paypal";
                bookingData.activity_image = activity_detail.image;
                var newBooking = new Booking(bookingData);
                var bookingSave = await newBooking.save();
                
                 /** Send Booking Confirmation Email to Customer **/
                var sendEmailResponse = await sendBookingEmail(bookingData, req.userinfo.user);

                /** Update Cart for Bookable Product **/
                var cartSubmitedData = { activity_id: activityId, host_id: hostId, quantity: 0, howItWorks: "book_now" }
                await _updateBookableActivityIntoCart(Activity, cartSubmitedData, req.userinfo.user._id);

                res.json({
                    status: 'success',
                    responseCode: 1,
                    error: false,
                    response: response
                });
            }else{
                res.json({
                    status: 'error',
                    responseCode: 0,
                    error: true,
                    response: response
                });
            }

        });

    })


    /**
        @@ CART PAYMENT
    **/
    router.post('/cartPay', async function(req, res, next){
        // 4. Return a success response to the client
        var totalAmount = req.body.totalAmount;
        var taxTotal = req.body.taxTotal;
        var discountPrice = req.body.discountPrice;
        var subTotal = req.body.subTotal;

        var Cart = helper.getModel("cart");
        var Order = helper.getModel("order");
        var User = helper.getModel("user");

        let cart = await Cart.findOne({user_id: req.userinfo.user._id});
        let customer_detail = await User.findOne({_id: req.userinfo.user._id});
        if(cart && cart.items && cart.items.length){
            var orderData = {};
            orderData.user_id = req.userinfo.user._id;
            orderData.items = cart.items;
            orderData.order_total = totalAmount;
            orderData.subTotal = cart.subTotal;
            orderData.taxTotal = taxTotal;
            orderData.discountPrice = discountPrice;
            orderData.payment = {};
            orderData.shipping_address = { "recipient_name": customer_detail.name, "line1": customer_detail.address, "city": customer_detail.city, "state": customer_detail.state, "postal_code": customer_detail.zip, "country_code": customer_detail.country };
            // orderData.order_number = "OD"+(parseInt(latestOrderNumber) + randomNumber(1, 10));
            orderData.order_number = "OD"+new Date().getTime()+""+ randomNumber(1, 10);
            orderData.payment_method = "paypal";
            orderData.status = 1;//COMPLETED
            orderData.how_it_works_options = "add_to_cart";
            var newOrder = new Order(orderData);
            var orderSave = await newOrder.save(); // Save New Order

            /** Send Order Confirmation Email to Customer **/
            var sendEmailResponse = await sendOrderEmail(Order, req.userinfo.user, orderSave._id);
            console.log("SEND ORDER CONFIRMATION EMAIL TO CUSTOMER == ", req.userinfo.user.email);
            var host_detail = await User.findOne({_id: cart.items[0].hostId});

            var sendEmailResponseHost = await sendOrderEmail(Order, host_detail, orderSave._id);
            console.log("SEND ORDER CONFIRMATION EMAIL TO HOST == ", host_detail.email);
            var removedCart = await Cart.findOneAndRemove({user_id: req.userinfo.user._id});

            // Customer Rewards
            var updatedRewards = await updateCustomerRewards(req.userinfo.user, totalAmount);

            res.json({
                status: 'success',
                responseCode: 1,
                error: false,
                response: orderData
            });
        }else{
            res.json({
                status: 'error',
                responseCode: 0,
                error: true,
            });
        }
    })

    /**
        @@ Checkout Pay for ZERO Amount
    **/

    router.post('/checkoutPay/', async function(req, res){

        var activityAmount = req.body.activityAmount;
        var quantity = req.body.quantity;
        var totalAmount = req.body.totalAmount;
        var taxTotal = req.body.taxTotal;
        var subTotal = req.body.subTotal;
        var discountPrice = req.body.discountPrice;
        var shippingAmount = req.body.shippingAmount || 0;
        var hostId = req.body.hostId;
        var activityId = req.body.activityId;
        var booking_date = req.body.selectedDate;
        var timeSlots = req.body.timeSlots;
        var timeSlot = req.body.timeSlot;
        var timezone = req.body.timezone;
        var activity_type = req.body.activity_type;
        var activity_name = req.body.activity_name || '';
        var activity_slug = req.body.activity_slug || ""
        

        var Booking = helper.getModel("booking");
        var Order = helper.getModel("order");
        var Activity = helper.getModel("activity");
        var User = helper.getModel("user");
        var activity_detail = await Activity.findOne({_id: activityId}, {"image": 1});
        let customer_detail = await User.findOne({_id: req.userinfo.user._id});

        var shippingName = req.body.shippingName || customer_detail.name;
        var companyName = req.body.companyName || customer_detail.name;
        var country = req.body.country || customer_detail.country;
        var address = req.body.address || customer_detail.address;
        var city = req.body.city || customer_detail.city;
        var state = req.body.state || customer_detail.state;
        var zip = req.body.zip || customer_detail.zip;

        // Create New Order
        var orderData = {};
        orderData.user_id = req.userinfo.user._id;
        var items = [{
            activityId: activityId,
            hostId: hostId,
            quantity: quantity,
            price: activityAmount,
            total: subTotal // Price * Quantity
        }];
        orderData.items = items;
        orderData.taxTotal = taxTotal;
        orderData.subTotal = subTotal;
        orderData.order_total = totalAmount;
        orderData.discountPrice = discountPrice;
        orderData.shipping_total = shippingAmount;
        orderData.payment = {};
        orderData.shipping_address = { "recipient_name": shippingName, "line1": address, "city": city, "state": state, "postal_code": zip, "country_code": country };
        orderData.order_number = "OD"+new Date().getTime()+""+ randomNumber(1, 10);
        orderData.payment_method = "paypal";
        orderData.status = 1;//COMPLETED
        orderData.how_it_works_options = "book_now";
        var newOrder = new Order(orderData);
        var orderSave = await newOrder.save();

        /** Send Order Confirmation Email to Customer **/
        var sendEmailResponse = await sendOrderEmail(Order, req.userinfo.user, orderSave._id);
        console.log("SEND ORDER CONFIRMATION EMAIL TO CUSTOMER == ", req.userinfo.user.email);
        var User = helper.getModel("user");
        var host_detail = await User.findOne({_id: hostId});
        /** Send Order Confirmation Email to Host **/
        var sendEmailResponseHost = await sendOrderEmail(Order, host_detail, orderSave._id);
        console.log("SEND ORDER CONFIRMATION EMAIL TO HOST == ", host_detail.email);
        
        // Customer Rewards
        var updatedRewards = await updateCustomerRewards(req.userinfo.user, totalAmount);

        // Create New Booking
        var bookingData = {};
        bookingData.user_id = req.userinfo.user._id;
        bookingData.host_id = hostId;
        bookingData.activity_id = activityId;
        bookingData.activity_name = activity_name;
        bookingData.activity_slug = activity_slug;
        bookingData.order_id = orderSave._id;
        bookingData.booking_price = activityAmount;
        bookingData.quantity = quantity;
        bookingData.total_amount = subTotal;
        bookingData.booking_id = "BK"+new Date().getTime()+""+ randomNumber(1, 10);
        bookingData.booking_date = new Date(booking_date);
        bookingData.timeSlot = timeSlot;
        bookingData.activity_type = activity_type;
        bookingData.timezone = timezone;
        bookingData.payment_status = 1;
        bookingData.payment_mode = "paypal";
        bookingData.activity_image = activity_detail.image;
        var newBooking = new Booking(bookingData);
        var bookingSave = await newBooking.save();
        
        /** Send Booking Confirmation Email to Customer **/
        var sendEmailResponse = await sendBookingEmail(bookingData, req.userinfo.user);

        /** Remove Activity From Cart **/
        /** Update Cart for Bookable Product **/
        var cartSubmitedData = { activity_id: activityId, host_id: hostId, quantity: 0, howItWorks: "book_now" }
        await _updateBookableActivityIntoCart(Activity, cartSubmitedData, req.userinfo.user._id);

        res.json({
            status: 'success',
            responseCode: 1,
            error: false,
            bookingData: bookingData,
            orderData: orderData
        });
    })

    /**
        @@ About Us 
        @@ View Common/about-us.html
    **/

    router.get('/about-us', async function(req, res, next) {
        var Setting = helper.getModel("setting");
        var conds = {  _id: "612334235e0432c85fd8ddc7"}
        var aboutUs = await Setting.findById(conds);
        res.render('common/about-us', {
            title: 'About us - Punjab Trading Company',
            aboutUs: aboutUs,
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    /**
        @@ Blog Page
    **/

    router.get('/blog', async function(req, res, next) {
       
       try {
            var Blog = helper.getModel('blog');
            var ClassType = helper.getModel('class_type');
            var blogData = await Blog.find({});
            var classCategoryList = await ClassType.find();
            console.log("blogData", blogData)

            res.render('common/blog', {
                title: 'Punjab Trading Company - Blogs',
                userinfo: req.userinfo,
                blogList: blogData,
                classCategoryList: classCategoryList,
                adminBaseURL: config.ADMIN_BASE_URL
                
            })
       } catch (error) {
           res.send(error)
       } 
    })

    router.get('/blog/:categoryslug', async (req,  res)=>{
        try {
            var Blog = helper.getModel('blog');
            var ClassType = helper.getModel('class_type');
            var categoryslug = req.params.categoryslug;
            var conds = {
                "blog_category_data.slug" : categoryslug
            };
            var classCategoryList = await ClassType.find();

            var blogList = await Blog.aggregate([
                {
                    $lookup: {
                        from: "class_types",
                        localField: "class_type",
                        foreignField: "_id",
                        as: "blog_category_data"
                    }
                },
                {
                    $project:{
                        _id:"$_id",
                        title: "$title",
                        description: "$description",
                        image: "$image",
                        status: "$status",
                        class_type: "$class_type",
                        created_at:"$created_at",
                        blog_category_data: "$blog_category_data",                       
                    }
                },
                {
                    $match: conds
                },
                
            ]);
            
            res.render('common/blog', {
                title: 'Punjab Trading Company - Blogs',
                userinfo: req.userinfo,
                blogList: blogList,
                classCategoryList: classCategoryList,
                categoryslug: categoryslug,
                adminBaseURL: config.ADMIN_BASE_URL   
            })
        } catch (error) {
            res.send(error)
        }
    })


    router.get('/privacy-policy', async function(req, res, next) {
        var CmsPage = helper.getModel('cms_page');
        var privacyPolicy = await CmsPage.findOne({_id: "60b4d07695d66e47b5f205c5"});
        res.render('common/privacy-policy', {
            title: 'Privacy Policy - Punjab Trading Company',
            userinfo: req.userinfo,
            privacyPolicy: privacyPolicy,
            error: false
        })
    })

    router.get('/terms-of-use', async function(req, res, next) {
        var Terms = helper.getModel('term');
        var termsConditions = await Terms.findOne({_id: "60b60efa05edd13aad319a2f"});
        res.render('common/terms-of-use', {
            title: 'Terms of Use - Punjab Trading Company',
            userinfo: req.userinfo,
            termsConditions: termsConditions,
            error: false
        })
    })

    router.get('/host-agreement', async function(req, res, next) {
        var Setting = helper.getModel("setting");
        var hostAgreement = await Setting.findOne({_id: "60b8b5e34d61d47a3dfb9eeb"});
        res.render('common/host-agreement', {
            title: 'Host Agreement - Punjab Trading Company',
            userinfo: req.userinfo,
            hostAgreement: hostAgreement,
            error: false
        })
    })

    /**
        @@ Recommendations
    **/

    var getRecommendations = async function(user_id){
        var ActivityView = helper.getModel("activity_view");
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var mongoose = require("mongoose");
        var recommendActivities = await ActivityView.aggregate([

            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"userData",
                }
            },
            {
                $lookup:{
                    from:"users",
                    localField:"host_id",
                    foreignField:"_id",
                    as:"hostData",
                }
            },
            {
                $lookup:{
                    from:"activities",
                    localField:"activity_id",
                    foreignField:"_id",
                    as:"activityData",
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activityData.activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $unwind:"$userData"
            },
            {
                $unwind:"$hostData"
            },
            {
                $unwind:"$activityData"
            },

            {
               $match: {  user_id: mongoose.Types.ObjectId(user_id) }
            },
            
            {
                 $project : {
                    _id : "$activity_id",
                    activity_id:"$activity_id",
                    user_id: "$user_id",
                    name: "$activityData.name",
                    slug: "$activityData.slug" ,
                    image: "$activityData.image",
                    amount: "$activityData.amount",
                    format: "$activityData.format",
                    short_name: "$activityData.short_name",
                    weekday: "$activityData.weekday" ,
                    description: "$activityData.description",
                    schedule:"$activityData.schedule",
                    created_at: "$activityData.created_at",
                    start_date: "$activityData.start_date",
                    end_date: "$activityData.end_date",
                    start_time: "$activityData.start_time",
                    end_time: "$activityData.end_time",
                    timezone: "$activityData.timezone",
                    duration_type: "$activityData.duration_type",
                    duration: "$activityData.duration" ,
                    ageGroupType: "$activityData.ageGroupType",
                    ageGroup: "$activityData.ageGroup",
                    ageFrom: "$activityData.ageFrom",
                    ageTo: "$activityData.ageTo",
                    activity_nature: "$activityData.activity_nature",
                    recurringFrequency: "$activityData.recurringFrequency",
                    recurrence: "$activityData.recurrence" ,
                    recurring: "$activityData.recurring",
                    activity_type: "$activityData.activity_type",
                    organizationName: "$hostData.organizationName",
                    activity_category_data: "$activity_category_data",
                    user_data:"$hostData",
                    viewed_date: "$created_at",
                }
            },
            
            {
                $sort:{
                    "viewed_date": -1
                }
            },
            { "$limit": 20 },

        ]);
        
        let uniqueCategories = [];
        let uniqueC = []
        var recommendCategories = recommendActivities.map(e => {
            if(e.activity_category_data){
                if (!uniqueCategories.includes(e.activity_category_data._id.toString())) {
                    uniqueCategories.push(e.activity_category_data._id.toString());
                    uniqueC.push(e.activity_category_data._id)
                }
            }
        });
        console.log("uniqueCategories", uniqueCategories)

        if(uniqueCategories && uniqueCategories.length){
            var otherRecommendations = await Activity.aggregate([
                {
                   $match: {  activity_category: { $in:  uniqueC.slice(0, 2) } }
                },
                {
                    $lookup:{
                        from:"users",
                        localField:"user_id",
                        foreignField:"_id",
                        as:"hostData",
                    }
                },

                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $unwind:"$activity_category_data"
                },
                
                {
                    $unwind:"$hostData"
                },
                
                {
                    $project : {
                        _id : "$activity_id",
                        activity_id:"$activity_id",
                        user_id: "$user_id",
                        name: "$name",
                        slug: "$slug" ,
                        image: "$image",
                        amount: "$amount",
                        format: "$format",
                        short_name: "$short_name",
                        weekday: "$weekday" ,
                        description: "$description",
                        schedule:"$schedule",
                        created_at: "$created_at",
                        start_date: "$start_date",
                        end_date: "$end_date",
                        start_time: "$start_time",
                        end_time:"$end_time",
                        timezone: "$timezone",
                        duration_type: "$duration_type",
                        duration: "$duration" ,
                        ageGroupType: "$ageGroupType",
                        ageGroup: "$ageGroup",
                        ageFrom: "$ageFrom",
                        ageTo: "$ageTo",
                        activity_nature: "$activity_nature",
                        recurringFrequency: "$recurringFrequency",
                        recurrence: "$recurrence" ,
                        recurring: "$recurring",
                        activity_type: "$activity_type",
                        organizationName: "$hostData.organizationName",
                        activity_category: "$activity_category",
                        activity_category_data: "$activity_category_data",
                        user_data:"$hostData",
                    }
                },
                
                { "$sort": { "created_at": -1 } },
                { "$limit": 28 },

            ]);
            recommendActivities = [].concat(otherRecommendations);
            recommendActivities.sort(function(a,b){
                var ia = uniqueCategories.indexOf(a.activity_category.toString());
                var ib = uniqueCategories.indexOf(b.activity_category.toString());
                return ia > ib? 1 : (ia<ib ? -1 : 0);
            });
        }
        return recommendActivities.slice(0, 8);
    }

    router.get('/recommendations', async function(req, res, next) {
        var activityList = await getRecommendations(req.userinfo.user._id);
        var currentDate = new Date();
        var dt = new Date();
        currentDate.setHours(0,0,0,0);

        res.render('common/recommendations', {
            title: 'Recommendations',
            userinfo: req.userinfo,
            activityList: reformatActivity(activityList, currentDate),
            currentDateTime: currentDate.getTime(),
            error: false
        });
    });

    /**
        @@ Popular Categories
    **/

    router.get('/popular-activities', async function(req, res, next) {
        var ActivityView = helper.getModel("activity_view");
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var popularActivities = await ActivityView.aggregate([

            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"userData",
                }
            },
            {
                $lookup:{
                    from:"users",
                    localField:"host_id",
                    foreignField:"_id",
                    as:"hostData",
                }
            },
            {
                $lookup:{
                    from:"activities",
                    localField:"activity_id",
                    foreignField:"_id",
                    as:"activityData",
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activityData.activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$userData"
            },
            {
                $unwind:"$hostData"
            },
            {
                $unwind:"$activityData"
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                 $group : {
                    _id : "$activity_id",
                    name:{ $first:"$activityData.name" },
                    format:{ $first:"$activityData.format" },
                    slug:{ $first:"$activityData.slug" },
                    image:{ $first:"$activityData.image" },
                    amount:{ $first:"$activityData.amount" },
                    activity_type:{ $first:"$activityData.activity_type" },
                    city:{ $first:"$activityData.city" },
                    state:{ $first:"$activityData.state" },
                    location:{ $first:"$activityData.location" },
                    short_name:{ $first:"$activityData.short_name" },
                    weekday:{ $first:"$activityData.weekday" },
                    created_at:{ $first:"$activityData.created_at" },
                    start_date:{ $first:"$activityData.start_date" },
                    end_date:{ $first:"$activityData.end_date" },
                    start_time:{ $first:"$activityData.start_time" },
                    timezone:{ $first:"$activityData.timezone" },
                    duration_type:{ $first:"$activityData.duration_type" },
                    duration:{ $first:"$activityData.duration" },
                    ageGroupType:{ $first:"$activityData.ageGroupType" },
                    ageGroup:{ $first:"$activityData.ageGroup" },
                    ageFrom:{ $first:"$activityData.ageFrom" },
                    ageTo:{ $first:"$activityData.ageTo" },
                    activity_nature:{ $first:"$activityData.activity_nature" },
                    recurringFrequency:{ $first:"$activityData.recurringFrequency" },
                    recurrence:{ $first:"$activityData.recurrence" },
                    recurring:{ $first:"$activityData.recurring" },
                    organizationName: { $first:"$hostData.organizationName" }, 
                    host_id: { $first:"$hostData._id" },
                    activity_category_data: { $first: "$activity_category_data"},
                    numberofrecords: { $sum: 1 }
                }
            },

            {
               $match: { "numberofrecords": { $gte: 2 } }
            },
            
            {
                $sort:{
                    "numberofrecords": -1
                }
            },
            { "$limit": 20 },

            ]);
            var currentDate = new Date();
            var dt = new Date();
            currentDate.setHours(0,0,0,0);
            res.render('common/popular-activities', {
                title: 'Punjab Trading Company Popular Product',
                userinfo: req.userinfo,
                activityList: reformatActivity(popularActivities, currentDate),
                currentDateTime: currentDate.getTime(),
                error: false
            });
    });


    /**
        @@ Popular Categories
    **/

    router.get('/popular-categories', async function(req, res, next) {
        var ActivityView = helper.getModel("activity_view");
        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var popularCategories = await ActivityView.aggregate([
            {
                $lookup:{
                    from:"activities",
                    localField:"activity_id",
                    foreignField:"_id",
                    as:"activityData",
                }
            },
            {
                $lookup:{
                    from:"class_types",
                    localField:"activityData.activity_category",
                    foreignField:"_id",
                    as:"categoryData",
                }
            },
            {
                $unwind:"$categoryData"
            },
            {
                $unwind:"$activityData"
            },
            
            {
                 $group : {
                    _id : "$categoryData._id",
                    name:{ $first:"$categoryData.name" },
                    slug:{ $first:"$categoryData.slug" },
                    image:{ $first:"$categoryData.image" },
                    numberofrecords: { $sum: 1 }
                }
            },

            {
               $match: { "numberofrecords": { $gte: 2 } }
            },
            
            {
                $sort:{
                    "numberofrecords": -1
                }
            }

            ]);

            res.json({popularCategories});
            return res.end();

            res.render('common/popular-categories', {
                title: 'Punjab Trading Company Popular Activity',
                userinfo: req.userinfo,
                activityList: popularCategories,
                error: false
            });
    });


    /**
        @@ Create Booking for Activity
    **/
    router.post('/create_activity_booking', async function(req, res, next){
        console.log("req.body", req.body);
        var posted_data = req.body;
        var selected_date = posted_data.selectedDate;
        var timeSlots = posted_data['timeSlots'];
        var activity_id = posted_data.activity_id;
        var amount = posted_data.amount;
        res.json({checkoutURL: '/checkout?selectedDate='+selected_date+'&timeSlots='+timeSlots+'&activity_id='+activity_id+'&amount='+amount, success: true});
        return res.end();
        
    })


    router.get('/refund', function(req, res, next) {

        var paypal = require('paypal-rest-sdk');
        // var CLIENT = 'ARw_x9sAO380-gLyzFY-tfiRyHKzF7k42xQDA3LAU6TQCdXwrJd_ITRKLDNg9eg_gjUlTOrHeHOdoq-c';

        // var SECRET = 'EKDwwacqF4s5pPq2FBuKPBVIymzdW0ohyY9xfR-igzUmK-m8TiA_6NuMAgN4p4PQ86eHqizkSNvdqgW2';

        var CLIENT = process.env.PAYPAL_API_KEY;

        var SECRET = process.env.PAYPAL_SECRET_KEY;

        paypal.configure({
          'mode': 'sandbox', //sandbox or live
          'client_id': CLIENT,
          'client_secret': SECRET
        });
        var data = {
            "amount": {
                "currency": "USD",
                "total": "0.01"
            }
        },
        saleId = "3KA507729S1391743";

        paypal.sale.refund(saleId, data, function (error, refund) {
            if (error) {
                throw error;
            } else {
                console.log("Refund Sale Response");
                res.json({refund: refund});
                return res.end();
            }

        });

    })

    router.post('/saveReview', function(req, res, next) {
        if(!req.body){
            req.flash('error_messages', 'Required params are missing');
            res.redirect(req.originalUrl);
        }
        var mongoose = require("mongoose");
        var rating = 0;
        if(req.body.rating && req.body.rating.length){
            rating = req.body.rating.length
        }
        var activity_id = req.body.review_activity_id;
        var activity_slug = req.body.review_activity_slug;
        var posted_data = { user_id: mongoose.Types.ObjectId(req.userinfo.user._id), rating: rating, message: req.body.review_message }
        var ActivitySchedule = helper.getModel("activity");

        ActivitySchedule.findOneAndUpdate(
           { _id: activity_id }, 
           { $push: { reviews: posted_data  } },
          function (error, success) {
                if (error) {
                    req.flash('error_messages', 'Something went wrong, please try again'+ error);
                    res.redirect(req.originalUrl);
                } else {

                    req.flash("success_messages", 'Your review and rating has been submitted successfully.');
                    return res.redirect("/activity-detail/"+activity_slug);
                }
            });
    });

    /**
        @@ All Upcoming Activities
    **/
    router.get('/upcoming-activities', async function(req, res, next) {

        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var startTime = new Date().getTime() + -24 * 60 * 60 * 1000;
        var upcomingActivities = await Activity.aggregate([
            { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"userData",
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $unwind:"$userData"
            },
            
            {
               $match: { $or: [ { start_date: { $gte: startTime } }, { end_date: { $gte: startTime } } ] }
            },

            {
                $project:{
                    _id:"$_id",
                    activity_id:"$_id",
                    name: "$name",
                    short_name: "$short_name",
                    slug: "$slug",
                    image: "$image",
                    amount: "$amount",
                    activity_type: "$activity_type",
                    description: "$description",
                    schedule:"$schedule",
                    format: "$format",
                    weekday: "$weekday",
                    created_at:"$created_at",
                    start_date: "$start_date",
                    end_date: "$end_date",
                    start_time: "$start_time",
                    timezone: "$timezone",
                    duration_type: "$duration_type",
                    duration: "$duration",
                    ageGroupType: "$ageGroupType",
                    ageGroup: "$ageGroup",
                    ageFrom: "$ageFrom",
                    ageTo: "$ageTo",
                    activity_nature: "$activity_nature",
                    recurringFrequency: "$recurringFrequency",
                    recurrence: "$recurrence",
                    recurring: "$recurring",
                    end_time:"$end_time",
                    user_data:"$userData",
                    activity_category_data: "$activity_category_data",
                    ratingAverage: "$ratingAverage"
                }
            },

        ]);

        upcomingActivities = upcomingActivities.filter(function(item){
            return  (item.start_date >= new Date().getTime() + ( parseFloat(item.timezone) * 60 * 60 * 1000 ) ) || (item.end_date >= new Date().getTime() + ( parseFloat(item.timezone) * 60 * 60 * 1000 ) ) 
        })
        var currentDate = new Date();
        var dt = new Date();
        currentDate.setHours(0,0,0,0);

        res.render('common/upcoming-activity', {
            title: 'Upcoming Activities',
            userinfo: req.userinfo,
            upcomingActivities: reformatActivity(upcomingActivities, currentDate),
            currentDateTime: currentDate.getTime(),
            error: false
        })
    });


    /**
        @@ All Kids Activities
    **/
    router.get('/kids-activities/:page*?', async function(req, res, next) {

        var User = helper.getModel("user");
        var Activity = helper.getModel("activity");
        var ClassType = helper.getModel('class_type');
        var perPage = parseInt(30);
        var page = req.params.page || 1;

        var conditions = { 
                            $or: [

                                { "ageFrom": { $gte: 0 }, "ageTo": { $lte: 12 } },
                                { "ageFrom": { $lte: 0 }, "ageTo": { $gte: 12 } },
                                { "ageFrom": { $lte: 0 }, "ageTo": { $gte: 0, $lte: 12 } },
                                { "ageTo": { $gte: 12 }, "ageFrom": { $gte: 0, $lte: 12 } },
                                { "ageGroup": "12" },
                                { "ageGroup" : "0-5" },
                                { "ageGroup" : "6-10" },
                                { "ageGroup" : "11-13" },
                                // { "ageGroupType" : "all-ages" }
                            ] 
                        };
        var totalKidsActivities = await Activity.countDocuments(conditions);
        var kidsActivities = await Activity.aggregate([
            
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"userData",
                }
            },
            {
                $lookup: {
                    from: "class_types",
                    localField: "activity_category",
                    foreignField: "_id",
                    as: "activity_category_data"
                }
            },
            {
                $unwind:"$activity_category_data"
            },
            {
                $unwind:"$userData"
            },

            {
                $project:{
                    _id:"$_id",
                    activity_id:"$_id",
                    name: "$name",
                    short_name: "$short_name",
                    slug: "$slug",
                    image: "$image",
                    amount: "$amount",
                    activity_type: "$activity_type",
                    description: "$description",
                    created_at:"$created_at",
                    ageGroupType: "$ageGroupType",
                    ageGroup: "$ageGroup",
                    ageFrom: "$ageFrom",
                    ageTo: "$ageTo",
                    user_data:"$userData",
                    activity_category_data: "$activity_category_data",
                }
            },

            {
               $match: conditions
            },
            
            { "$sort": { "short_name": 1 } },

            { $skip : perPage * page - perPage },

            { "$limit": perPage },

        ]);

        // console.log('totalKidsActivities ==== ', totalKidsActivities)
        console.log('kidsActivities ==== ', kidsActivities.length)
        
        var pagination_html = "";
        var pages = Math.ceil(totalKidsActivities / perPage);
        var i = Number(page) > 5
            ? Number(page) - 4
            : 1;
        for (; i <= Number(page) + 4 && i <= pages; i++) {
            if (i == page) {
                pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
            } else {
                pagination_html += '<li class="page-item"><a class="page-link" href="/activity_search/' + i + '">' + i + "</a></li>";
            }
            if (i == Number(page) + 4 && i < pages) {
                pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
            }
        }
        var currentDate = new Date();
        var dt = new Date();
        currentDate.setHours(0,0,0,0);

        var allCategories = await ClassType.aggregate([
                {
                    $project:{
                        _id:"$_id",
                        status:"$status",
                        name: "$name",
                        slug: "$slug",
                        icon: "$icon",
                    }
                },
                {
                    $match: {status: true}
                },
                { "$sort": { "name": 1 } },
                
            ]);

        res.render('common/kids-activity', {
            title: 'Kids Activities',
            userinfo: req.userinfo,
            kidsActivities: reformatActivity(kidsActivities, currentDate),
            kidsActivities: kidsActivities,
            allCategories: allCategories,
            currentDateTime: currentDate.getTime(),
            current: page,
            pages: pages,
            pagination_html: pagination_html,
            error: false
        })
    });

    /**
        @@ Contact Us Page
    **/
    router.get('/contact-us', function(req, res, next) {
        res.render('contact', {
            title: 'Punjab Trading Company Contact Us',
            userinfo: req.userinfo,
            error: false
        })
    });

    router.post('/saveContactMessage', async (req, res)=>{

        var request = require('request');

        var Contact = helper.getModel("contact");
        var posted_data = {};
        posted_data.name= req.body.name;
        posted_data.email= req.body.email;
        posted_data.subject= "Message From Contact Us Form";
        posted_data.message= req.body.message;
        posted_data.phone= req.body.phone;
        posted_data.type=1;
        posted_data.status=0;
        
        var newContact = new Contact(posted_data);
        var saveContact = await newContact.save();

        if(saveContact){
            req.flash("success_messages", "We have successfully received your message. Our team will contact you shortly.");
            return res.redirect('/contact-us');
        }else{
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect('/contact-us');
        }
    })

    router.get('/forgot-password', function(req, res, next) {
        if(req.userinfo.user){
            return res.redirect('/');
        }
        res.render('common/forgot-password', {
            title: 'Punjab Trading Company Forgot Password',
            userinfo: req.userinfo,
            error: false
        })
    });

    router.post('/emailSend', async (req, res)=>{
        if(req.body.email_otp)
            var email = req.body.email_otp.toLowerCase();
       var User = helper.getModel("user");
       var OTP = getOtpModel();
       var data = await User.findOne({email:email});
       if(data){
        var otpEmail = await OTP.findOne({email:email});
        console.log(otpEmail);
           if(otpEmail !== null && otpEmail.email == email){
                // console.log('otpEmail', otpEmail.email)
                var otpcode = helper.randomID(6);
                let expireIn=  new Date().getTime() + 300*1000;
                var updateOTP = await OTP.findOneAndUpdate({ email:email},{ $set:{ code: otpcode, expireIn: expireIn } },{ new: true } );
                console.log('updateOTP', updateOTP);
           }else{
            var otpcode = helper.randomID(6);
            let otpData = new OTP({
                email: email,
                code: otpcode,
                expireIn: new Date().getTime() + 300*1000
            })
            let otpResponse = await otpData.save();
            console.log(otpResponse);
          }
            
            var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'forgot-password.html'));
            html_content = (html_content + "").replace("{{OTP}}", otpcode);
            // Send EMAIL
            var mailOptions = {
                from: '"Punjab Trading Company" <punjabtradco1999@gmail.com>',
                to: email,
                subject: "Forgot password OTP",
                text: "Punjab Trading Company",
                html: html_content // html body
            };
            mailer.sendMail(mailOptions, function(error, info){
                console.log('error', error);
                console.log('info', info);
                if (error) {
                    req.flash("error_messages", 'Something went wrong while sending OTP, please try again.');
                    return res.redirect('/forgot-password');
                }
                // send mail with defined transport object
                req.flash("success_messages", "We have sent an OTP to your email address. Please check your email.");
                return res.redirect('/sendotp') 
            });
        }else{
            req.flash("error_messages", 'This email doesn\'t exist in our record.');
            return res.redirect('/forgot-password');
        } 
    })
    router.get('/sendotp', function(req, res, next) {
        res.render('common/otp', {
            title: 'Punjab Trading Company Enter OTP',
            userinfo: req.userinfo,
            error: false
        })
    });
    router.post('/sendotp', async (req, res)=>{
        var otp = req.body.otp;
        var User = helper.getModel('user');
        var OTP = getOtpModel();
        var data = await OTP.findOne({code:otp});
        if(data && data.code == otp){
            var email = data.email;
            var user_detail = await User.findOne({email:email});
            return res.redirect('/reset-password/'+user_detail._id.toString());
        }else{
            req.flash("error_messages", 'OTP doesn\'t not match, Please enter your correct OTP');
            return res.redirect('/sendotp');
        }
    })

    router.get('/reset-password/:user_id', async (req, res)=>{
        var User = helper.getModel('user');
        var user_id = req.params.user_id;
        if(user_id){
            var user_detail = await User.findOne({_id:user_id});
            res.render('common/reset-password', {
                title: 'Punjab Trading Company Enter OTP',
                userinfo: req.userinfo,
                userData: user_detail,
                error: false
            })
        }else{
            res.render('error', {
                title: 'Page not Found',
                userinfo: req.userinfo,
            });
        }
    })

    router.post('/reset-password', async (req, res)=>{
        var User = helper.getModel('user');
        var user_id = req.body.user_id;
        var password = req.body.password;
        
        if(user_id && password){
            password = helper.password(req.body.password);
            var user_data = await User.findOneAndUpdate({ _id: user_id},{ $set:{ password: password, userFromOldWebsite: false } },{ new: true });
            console.log("test user data", user_data);
            console.log("reset password", user_data.password);
            res.redirect('/login');
        }
    })




    router.post('/checkCoupon', async(req, res, next)=>{
        var couponValue = req.body.couponValue;
        var activity_id = req.body.activity_id;
        var Coupon = helper.getModel("coupon");

        if(couponValue){
            var couponExists = await Coupon.findOne({title: new RegExp(couponValue, "i") });
            if(couponExists){
                if(couponExists.forActivity && couponExists.forActivity.length){

                    const couponIndexFound = couponExists.forActivity.findIndex(item => item.toString() == activity_id);
                    console.log("coupon indexFound", couponIndexFound)
                    if (couponIndexFound !== -1 ) {
                        res.json({
                            error: false,
                            message: 'success',
                            couponExists: couponExists,
                            forCurrentActivity: true,
                            responseCode: 1
                        });
                        return res.end();
                    }else{
                        res.json({
                            error: true,
                            message: 'This coupon is not valid for this activity',
                            couponExists: couponExists,
                            forCurrentActivity: false,
                            responseCode: 0
                        });
                        return res.end();
                    }
                }else{
                    res.json({
                        error: false,
                        message: 'success',
                        couponExists: couponExists,
                        forCurrentActivity: false,
                        forAllActivity: true,
                        responseCode: 1
                    });
                    return res.end();
                }
            }else{
                res.json({
                    error: true,
                    message: 'This coupon doesn\'t exists in our record',
                    responseCode: 0
                });
                res.end();
            }
        }else{
            res.json({
                error: true,
                message: 'Something went wrong, please try again',
                responseCode: 0
            });
            res.end();
        }
    });

    router.get('/booking_appointment', async (req, res)=>{
        var Contact = helper.getModel("contact");
        var bookingList = await Contact.find({type: 3});
        console.log("booking data ", bookingList);
        res.render('common/booking-appointment', {
            title: 'Punjab Trading Company Booking-Appointment',
            userinfo: req.userinfo,
            bookingList: bookingList,
            error: false
        });
    });

    router.post("/getBooking", async (req, res)=>{
        var moment = require("moment");
        var date=  req.body.date;
        var newDate = new Date(date);
        console.log("Booking Date", (newDate));
        var Contact = helper.getModel("contact");
        var bookingList = await Contact.find({type: 2, bookingdate: newDate});
        res.json(bookingList);
        return res.end();  
    });

    router.post('/saveBooking', async (req, res)=>{
        var Contact = helper.getModel('contact');
        console.log('tym',req.body.weekday);
        var date=  req.body.date;
        var newDate = new Date(date);
        
        console.log("booking data before save",newDate);
        var posted_data = {}
        posted_data.name = req.body.bookingName;
        posted_data.email = req.body.bookingEmail;
        posted_data.subject = "New Appointment";
        posted_data.message = "Received a new appointment with "+posted_data.name;
        posted_data.bookingdate = newDate;
        posted_data.bookingtime = req.body.weekday;
        posted_data.type = 2;  // Booking
        posted_data.status = 0;  // Status

        console.log("booking data before save",req.body);
        var newBooking = new Contact(posted_data);
        var saveBooking = await newBooking.save();
        console.log("save booking data", saveBooking);
        if(saveBooking){
            req.flash("success_messages", 'We have successfully received your message. Our team will contact you shortly.');
            return res.redirect("/contact-us");
        }else {
            res.render('error', {
                title: 'Make an Appointment',
                userinfo: req.userinfo,
            });
        }
    });


    router.get("/sendCartRecoveryMail", async (req, res)=>{
        var Cart = helper.getModel("cart");
        var User = helper.getModel("user");
        var populateQuery = { path: 'user_id', select: "name email" }
        var startTime = new Date().getTime() - (12 * 60 * 60 * 1000);
        var cartData = await Cart.find({ items : { $size : 1 }, "createdAt" : { $lte :  startTime} }).populate(populateQuery);
        var loadedUsers = 0
        if(cartData && cartData.length){

            cartData.forEach(async function(c, ind){
                if(c.user_id && c.user_id.email){

                    var html_content = fs.readFileSync(
                                path.join(
                                    path.dirname(require.main.filename),
                                    "views",
                                    "email_templates",
                                    "cart-reminder.html"
                                )
                            );
                    
                    var item_count = (c.items.length>1)?c.items.length+" items": c.items.length+" item";

                    html_content = (html_content + "").replace("{{NAME}}", c.user_id.name).replace("{{ITEM_COUNT}}", item_count);

                    var cartRecoveryMailOptions = {
                        from: '"Punjab Trading Company" <punjabtradco1999@gmail.com>',
                        to: c.user_id.email,
                        subject: "Cart Reminders",
                        text: 'Cart Reminders',
                        html: html_content // html body
                    };

                    mailer.sendMail(cartRecoveryMailOptions);
                }
                if(++loadedUsers >= cartData.length){

                    return res.status(200).json({message: "sent reminder email to "+loadedUsers+ " users"});
                }

            })
        }else{
            return res.sendStatus(201);
        }

    });


    router.get('/blog-detail/:id', async (req, res)=>{
        try {
            var Blog = helper.getModel('blog');
            var blogComment = helper.getModel('blogComments');
            var blog_id = req.params.id;
            var conds = {
                _id: blog_id
            };
            var ClassType = helper.getModel('class_type');
            var populateQuery = { path: 'class_type', select: "name slug" };

            var blogDetail = await Blog.findOne(conds).populate(populateQuery);

            var blogComments = await blogComment.find({blog_id: blog_id}).sort({created_at: -1});
            var allBlogs = await Blog.find().limit(3).sort({created_at: -1});
            
            res.render('common/blog-detail', {
                title: 'Blog Detail - Punjab Trading Company',
                blogData: blogDetail,
                blogComments: blogComments,
                allBlogs:allBlogs,
                userinfo: req.userinfo,
                adminBaseURL: config.ADMIN_BASE_URL,
                error: false
            });
        } catch (error) {
            req.flash('error_messages', 'Something went wrong, please try again'+ error);
            res.redirect('/blog');
        }
    });

    //save Blog comments
    router.post("/saveBlogComments", async (req, res)=>{
            
        console.log("data", req.body);
        var blogComment = helper.getModel("blogComments");
        var blog_id = req.body.blog_id;
        var posted_data = {};
       
        posted_data.blog_id= blog_id;
        posted_data.name = req.body.name;
        posted_data.email = req.body.email;
        posted_data.message = req.body.message;
       
        console.log("posted data ", posted_data);
        var newBlogComment = new blogComment(posted_data)
        var saveBlogComment = await newBlogComment.save();
        console.log("save blog comment ", saveBlogComment);
        if(saveBlogComment){
            req.flash("success_messages", "You have posted a comment successfully.");
            return res.redirect(`/blog-detail/${blog_id}`);
        }else{
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect(`/blog-detail/${blog_id}`);
        }    
    })


    router.post("/cancel-checkout", async (req, res)=>{

        var User = helper.getModel("user");
        var userName = req.userinfo.user.name;
        var checkoutURL = req.body.checkoutURL;

        if(!checkoutURL){
            return res.sendStatus(500);
        }
        var html_content = fs.readFileSync(
                                path.join(
                                    path.dirname(require.main.filename),
                                    "views",
                                    "email_templates",
                                    "checkout-reminder.html"
                                )
                            );

        var purchaseLink = '<a href="'+checkoutURL+'">Click here</a>';

        html_content = (html_content + "").replace("{{NAME}}", userName).replace("{{purchaseLink}}", purchaseLink);

        var checkoutMailOptions = {
            from: '"Punjab Trading Company" <punjabtradco1999@gmail.com>',
            to: req.userinfo.user.email,
            subject: "Checkout Reminder",
            text: 'Checkout Reminder',
            html: html_content // html body
        };

        mailer.sendMail(checkoutMailOptions);
        return res.sendStatus(200);
    });

    /**
        For Marketing Purpose
    **/

    router.get('/register', async function(req, res, next) {
        var ClassType = helper.getModel("class_type");
        var categoryList  = await ClassType.find({status: true}, null, { sort: { name: 1} });
        res.render('common/register', {
            title: 'Punjab Trading Company Register',
            userinfo: req.userinfo,
            categoryList: categoryList,
            error: false
        })
    });

    router.post('/createNewRegister', async (req, res)=>{

        var Customer = helper.getModel("customer");
        var posted_data = {};
        posted_data.name= req.body.name;
        posted_data.email= req.body.email;
        posted_data.subject= "Message From New Marketing Page";
        posted_data.message= req.body.message;
        posted_data.phone= req.body.phone;
        posted_data.uInterests= req.body.uInterests;
        posted_data.type=1;
        posted_data.status=0;
        
        var newContact = new Customer(posted_data);
        var saveContact = await newContact.save();

        if(saveContact){
            req.flash("success_messages", "Thanks for your valuable time. Please check our products on <a style=\"text-decoration: underline;color: #2b99f8;\" href=\"https://pureelo.com\">www.pureelo.com</a> and we will get in touch with you very soon!!!!");
            return res.redirect('/register');
        }else{
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect('/register');
        }
    })

    /**
        @@ Get Cart Items Count
    **/
    router.get('/getUserCartCount', async function(req, res, next) {

        if(req.userinfo.user){
            try {
                var Cart = helper.getModel("cart");
                var ActivitySchedule = helper.getModel("activity");
                var User = helper.getModel("user");
                let cart = await Cart
                            .findOne({user_id: req.userinfo.user._id});                

                if(cart){
                    res.json({
                        error: false,
                        responseCode: 1,
                        message: "Success",
                        cart_count: cart.items.length
                    })
                    return res.end();
                }else{
                    res.json({
                        error: false,
                        responseCode: 1,
                        message: "Success",
                        cart_count: 0
                    })
                    return res.end();
                }
            }catch (err) {
                console.log("Cart Error === ", err)
                res.json({
                    error: true,
                    responseCode: 0,
                    message: "Something Went Wrong, please try again: "+ err
                })
                return res.end();
            }
        }else{
            return res.sendStatus(400);
        }
    });


    const newPayment = async (req, res) => {
         try {
             const crypto = require('crypto');
             const axios = require('axios');
             const merchantTransactionId = 'TMT' + Date.now();
             const {price, phone, name} = req.body;

             const userId=req.userinfo.user._id;
             var merchantUserId = 'MUID' + userId;
             const data = {
                "merchantId": process.env.MERCHANT_ID,
                "merchantTransactionId": merchantTransactionId,
                "merchantUserId": merchantUserId,
                "name": req.userinfo.user.name,
                "amount": Number(price)*100, // convert into paisa
                "redirectUrl": `https://theminitrunk.com/transactionStatus/${merchantTransactionId}`,
                "redirectMode": "POST",
                "callbackUrl": "https://theminitrunk.com/callback-payment",
                "mobileNumber": "9690429665",
                "paymentInstrument": {
                    "type": "PAY_PAGE",
                }
             };

            console.log("Payload Data ==== ", data);

            const payload = JSON.stringify(data);
            const payloadMain = Buffer.from(payload).toString('base64');
            const keyIndex = 1;
            const string = payloadMain + '/pg/v1/pay' + process.env.SALT_KEY;
            const sha256 = crypto.createHash('sha256').update(string).digest('hex');
            const checksum = sha256 + '###' + keyIndex;
            console.log("checksum", checksum);
            const prod_URL = "https://api.phonepe.com/apis/hermes/pg/v1/pay"
            const options = {
                method: 'post',
                url: prod_URL,
                headers: {
                    accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-VERIFY': checksum
                },
                data: {
                    request: payloadMain
                }
            };
            axios.request(options).then(async function (response) {
                console.log("RESPONSE === ", response.data);
                // return res.redirect(response.data.data.instrumentResponse.redirectInfo.url)
                var User = helper.getModel("user");
                var Cart = helper.getModel("cart");
                await User.findOneAndUpdate({ _id: userId},{ $set:{ merchantTransactionId: merchantTransactionId} },{ new: true });
                await Cart.findOneAndUpdate({ user_id: userId},{ $set:{ merchantTransactionId: merchantTransactionId} },{ new: true });
                res.status(200).send({
                     message: response.data.message,
                     success: true,
                     PAYMENT_INITIATED_URL: response.data.data.instrumentResponse.redirectInfo.url
                })
            })
            .catch(function (error) {
                console.error(error);
                res.status(500).send({
                     message: error.message,
                     success: false
                 })
            });
        } catch (error) {
             res.status(500).send({
                 message: error.message,
                 success: false
             })
        }
    }

    router.post('/newPayment', newPayment);

    router.post('/callback-payment/', async function(req, res){
        var json_data = req.body;
        console.log("CALLBACK DATA", json_data)
        res.status(200).send({
            success: true
        })
    })


    const checkStatus = async(req, res) => {

        console.log("Status Data --- ", req.params)
        console.log("Status Data --- ", req.body)
        const { code, transactionId, merchantOrderId, amount } = req.body;

        const crypto = require('crypto');
        const axios = require('axios');
        const merchantTransactionId = req.params['txnId']
        const merchantId = process.env.MERCHANT_ID
        const keyIndex = 1;
        const string = `/pg/v1/status/${merchantId}/${merchantTransactionId}` + process.env.SALT_KEY;
        const sha256 = crypto.createHash('sha256').update(string).digest('hex');
        const checksum = sha256 + "###" + keyIndex;
        const options = {
         method: 'GET',
         url: `https://api.phonepe.com/apis/hermes/pg/v1/status/${merchantId}/${merchantTransactionId}`,
         headers: {
                accept: 'application/json',
                'Content-Type': 'application/json',
                'X-VERIFY': checksum,
                'X-MERCHANT-ID': `${merchantId}`
            }
         };
        // CHECK PAYMENT STATUS
         axios.request(options).then(async(response) => {
         if (response.data.code === 'PAYMENT_SUCCESS') {
            console.log(response.data)

            let amountInPaisa = response.data.data.amount;
            let amountInRupee = amountInPaisa / 100;
            var Cart = helper.getModel("cart");
            var Order = helper.getModel("order");
            var User = helper.getModel("user");

            let cart = await Cart.findOne({merchantTransactionId: merchantTransactionId});
            let customer_detail = await User.findOne({merchantTransactionId: merchantTransactionId});

            var orderData = {};
            orderData.user_id = customer_detail._id;
            orderData.items = cart.items;
            orderData.order_total = amountInRupee;
            orderData.subTotal = cart.subTotal;
            orderData.taxTotal = 0;
            orderData.discountPrice = 0;
            orderData.shipping_total = 0;
            orderData.payment = response.data.data;
            orderData.transactionId = response.data.data?.transactionId;
            orderData.order_number = response.data.data?.merchantTransactionId;
            orderData.payment_method = response.data.data?.paymentInstrument?.type;
            orderData.status = 1; //COMPLETED
            orderData.how_it_works_options = "add_to_cart";
            orderData.shipping_address = { "recipient_name": customer_detail.name, "line1": customer_detail.address, "city": customer_detail.city, "state": customer_detail.state, "postal_code": customer_detail.zip, "country_code": customer_detail.country };
            var newOrder = new Order(orderData);
            var orderSave = await newOrder.save(); // Save New Order
                        
            await Cart.findOneAndRemove({user_id: customer_detail._id});

            /** Send Order Confirmation Email to Customer **/
            var sendEmailResponse = await sendOrderEmail(Order, customer_detail, orderSave._id);
            console.log("SENT ORDER CONFIRMATION EMAIL TO CUSTOMER == ", customer_detail.email);
            var host_detail = await User.findOne({_id: cart.items[0].hostId});
            var sendEmailResponseHost = await sendOrderEmail(Order, host_detail, orderSave._id);
            console.log("SENT ORDER CONFIRMATION EMAIL TO HOST == ", host_detail.email);
            // return res.send(sendEmailResponse);

            // return res.status(200).send({success: true, message: response.data.message});
            req.flash('success_messages', response.data.message);
            return res.redirect("/customer/order-history")
         } else {
            req.flash('error_messages', response.data.message );
            return res.redirect("/cart")
            // return res.status(400).send({success: false, message: response.data.message });
         }
         })
         .catch((err) => {
            console.log("Error == ", err);
            // res.status(500).send({msg: err.message});
            req.flash('error_messages', err.message);
            return res.redirect("/cart");
         });
    };

    router.post('/transactionStatus/:txnId', checkStatus);

    module.exports = router;


    router.get('/about', async function(req, res, next) {
        
        res.render('about', {
            title: 'About us',
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    router.get('/my-cart', async function(req, res, next) {
        
        res.render('cart', {
            title: 'About us',
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    router.get('/my-checkout', async function(req, res, next) {
        
        res.render('checkout', {
            title: 'Checkout',
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    router.get('/product', async function(req, res, next) {

        var categoryName = req.query['q'];
        var searchKeyword = req.query['searchKeyword'] || '';
        var activityAmount = req.query.amount || 0;
        
        var activityDate = req.query.date || 0;
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var conditions = {};
       
        if(req.userinfo.user){
             var userId = req.userinfo.user._id || false
        }else{
             var userId = false;
        }
       
      //  let userId = req.userinfo.user._id || false
        if(categoryName && categoryName!='all')
            conditions["activity_category_data.slug"] = categoryName;
        if(searchKeyword)
            conditions = {...conditions,
                            $or: [
                                    { "name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "user_data.name": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "user_data.organizationName": new RegExp("(^|\\W)"+RegExp.escape(searchKeyword)+"($|\\W)", "i") },
                                    { "activity_subcategory_data.name": new RegExp(RegExp.escape(searchKeyword), "i") }

                                ]
                        };
        if(activityAmount)
            
            conditions = {...conditions,
                            "amount" : { $lte : parseInt(activityAmount) }
                        };
                        console.log(activityDate);  
        if(activityDate=='week'){
            console.log(activityDate);  
            const now = new Date();
            const lastWeek = new Date();
            lastWeek.setDate(now.getDate() - 7);
            conditions = {...conditions,
                created_at: { $gte: lastWeek, $lte: now }
            };
        }
        if(activityDate=='month'){
            const now = new Date();
            const lastMonth = new Date();
            lastMonth.setMonth(now.getMonth() - 1);
            conditions = {...conditions,
                created_at: { $gte: lastMonth, $lte: now }
            };
        }
        if(activityDate=='year'){
            const now = new Date();
    const lastYear = new Date();
    lastYear.setFullYear(now.getFullYear() - 1);
            conditions = {...conditions,
                created_at: { $gte: lastYear, $lte: now }
            };
        }
        console.log("conditions", conditions)
        var mongoose = require("mongoose");
        // var perPage = parseInt(process.env.PER_PAGE);
        var perPage = 8;
        var page = 1;

        try {
            var totalActivitiesCount = await ActivitySchedule.aggregate([
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $lookup: {
                        from: "sub_categories",
                        localField: "activity_subcategory",
                        foreignField: "_id",
                        as: "activity_subcategory_data"
                    }
                },
                
                { $match: conditions },
                {
                    $count: "activity_count"
                }
                
            ]);
            var totalActivities  = (totalActivitiesCount && totalActivitiesCount.length)?totalActivitiesCount[0].activity_count:0;
            // Build aggregation pipeline - conditionally include wishlist lookup only if userId is valid
            var aggregationPipeline = [
                // { $addFields : { ratingAverage : {$avg : "$reviews.rating"}} },
                {
                    $lookup:{
                        from:"users",
                        localField:"user_id",
                        foreignField:"_id",
                        as:"user_data"
                    }
                },
                {
                    $lookup: {
                        from: "class_types",
                        localField: "activity_category",
                        foreignField: "_id",
                        as: "activity_category_data"
                    }
                },
                {
                    $lookup: {
                        from: "sub_categories",
                        localField: "activity_subcategory",
                        foreignField: "_id",
                        as: "activity_subcategory_data"
                    }
                }
            ];

            // Only add wishlist lookup if user is logged in and userId is valid
            if (userId && userId !== false) {
                aggregationPipeline.push({
                    $lookup: {
                        from: "wishlists",
                        let: { activityId: "$_id" },
                        pipeline: [
                            {
                                $match: {
                                    $expr: {
                                        $and: [
                                            { $eq: ["$activity_id", "$$activityId"] },
                                            { $eq: ["$user_id", mongoose.Types.ObjectId(userId)] }
                                        ]
                                    }
                                }
                            }
                        ],
                        as: "wishlist_data"
                    }
                });
                
                // Add isWishlist field when user is logged in
                aggregationPipeline.push({
                    $addFields: {
                        isWishlist: { $gt: [{ $size: "$wishlist_data" }, 0] }
                    }
                });
            } else {
                // Add isWishlist as false for non-logged-in users
                aggregationPipeline.push({
                    $addFields: {
                        isWishlist: false
                    }
                });
            }

            aggregationPipeline.push(
                {
                    $unwind:"$user_data"
                },
                {
                    $unwind:"$activity_category_data"
                },
                {
                    $project:{
                        _id:"$_id",
                        activity_id:"$_id",
                        name: "$name",
                        short_name: "$short_name",
                        format: "$format",
                        slug: "$slug",
                        image: "$image",
                        amount: "$amount",
                        activity_type: "$activity_type",
                        description: "$description",
                        created_at:"$created_at",
                        ageGroupType: "$ageGroupType",
                        ageGroup: "$ageGroup",
                        ageFrom: "$ageFrom",
                        ageTo: "$ageTo",
                        activity_nature: "$activity_nature",
                        user_id:"$user_id",
                        user_data:"$user_data",
                        activity_category_data: "$activity_category_data",
                        activity_subcategory_data: "$activity_subcategory_data",
                        isWishlist:"$isWishlist"
                    }
                },
                {
                    $match: conditions
                },
                { "$sort": { "short_name": 1 } },
                { $skip : perPage * page - perPage },
                { "$limit": perPage }
            );

            var activitySearchResults = await ActivitySchedule.aggregate(aggregationPipeline);

            var pagination_html = "";
            var pages = Math.ceil(totalActivities / perPage);
            var i = Number(page) > 5
                ? Number(page) - 4
                : 1;
            for (; i <= Number(page) + 4 && i <= pages; i++) {
                if (i == page) {
                    pagination_html += '<li class="current"><a class="current">' + i + "</a></li>";
                } else {
                    pagination_html += '<li class="page-item"><a class="" href="/activity_search/' + i + '">' + i + "</a></li>";
                }
                if (i == Number(page) + 4 && i < pages) {
                    pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
                }
            }

            var allCategories = await ClassType.aggregate([
                {
                    $project:{
                        _id:"$_id",
                        status:"$status",
                        name: "$name",
                        slug: "$slug",
                        icon: "$icon",
                    }
                },
                {
                    $match: {status: true}
                },
                { "$sort": { "name": 1 } },
                
            ]);
            var currentDate = new Date();
            var dt = new Date();
            currentDate.setHours(0,0,0,0);

            // console.log("activitySearchResults =====", activitySearchResults)
            console.log('aggregationPipeline', JSON.stringify(aggregationPipeline))

            res.render('product', {
                title: 'Product',
                userinfo: req.userinfo,
                // activityList: reformatActivity(activitySearchResults, currentDate),
                activityList: activitySearchResults,
                categoryName: categoryName,
                searchKeyword: searchKeyword,
                activityAmount: activityAmount,
                allCategories: allCategories,
                currentDateTime: currentDate.getTime(),
                current: page,
                pages: pages,
                pagination_html: pagination_html,
                error: false
            });
        }catch(err) {
            console.error("Error in Product Search By Category === ", err.message);
            res.render('error', {
                title: 'Product Search',
                userinfo: req.userinfo,
            });
        }
    })

    router.get('/product-details', async function(req, res, next) {
        
        res.render('product-details', {
            title: 'About us',
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    router.get('/wishlist', async function(req, res, next) {
        console.log("wishlistActivities")
        const Wishlist=helper.getModel('wishlist');
        var mongoose = require("mongoose");
        const userId = mongoose.Types.ObjectId(req.userinfo?.user?._id);

        const wishlistData = await Wishlist.aggregate([
        
            // 1️⃣ Match user
            {
                $match: { user_id: userId }
            },
        
            // 2️⃣ Join with activity table
            {
                $lookup: {
                    from: "activities",   // collection name (important)
                    localField: "activity_id",
                    foreignField: "_id",
                    as: "activity_data"
                }
            },
        
            // 3️⃣ Convert array to object
            {
                $unwind: "$activity_data"
            },
        
            // 4️⃣ Replace root to return full activity fields only
            {
                $replaceRoot: { newRoot: "$activity_data" }
            },
        
            // 5️⃣ Optional: sort newest first
            {
                $sort: { created_at: -1 }
            }
        
        ]);
      res.render('wishlist', {
            title: 'About us',
            wishlistActivities:wishlistData,
            adminBaseURL: config.ADMIN_BASE_URL,
            userinfo: req.userinfo,
            error: false
        })
    })

    // Optionally set a different controller name...this defaults to current file path, excluding base route dir path and file extension.
    // So, for a file, /routes/foo/bar/foobar.js, where /routes/ is base route dir, controller will default to foo/bar/foobar
    // Also, if some file is named index.js, then the full name is ignored, but the path is taken into consideration for defining controller name

    //module.exports.controller = "";
})();

