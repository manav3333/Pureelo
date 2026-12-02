const { read, copyFileSync } = require('fs');

(function (){
	var express = require('express');
	var router = express.Router();
	var jwt = require('jsonwebtoken');
	const path = require('path');
    var nodemailer = require('nodemailer');
    var fs = require('fs');
	const config = require(path.dirname(require.main.filename) + path.sep + 'config' + path.sep + 'index.json');
    const mailer = require(path.dirname(require.main.filename) + path.sep + 'config' + path.sep + 'mailer.js');

	function requireLogin(req, res, next) {
        if (!req.userinfo.user) {
            res.redirect("/login");
        } else {
            next();
        }
    }

    function checkAuthentication(req, res, next) {
        var User = helper.getModel("user");
        if (req.userinfo && req.userinfo.user) {
            // Check if session exists lookup the user in the DB by pulling their email from
            // the session
            if (req.userinfo.user.username) {
                User
                    .findOne({
                        email: req.userinfo.user.email,
                        username: req.userinfo.user.username,
                        // user_type: req.userinfo.user.user_type,
                        user_type: 2,
                    }, function (err, user) {

                        if (err || !user) {
                            // if the user isn't found in the DB, reset the session info and redirect the
                            // user to the login page
                            req
                                .session
                                .reset();
                            res.clearCookie("token");
                            res.redirect("/login");
                        } else {
                            next();
                        }
                    });
            } else {
                next();
            }
        }
    }

    // Middle-ware
    router.use(requireLogin);
    router.use(checkAuthentication);

	// Redirect to Login if root 
	router.get('/account', async function(req, res, next) {
        var User = helper.getModel("user");
        var SubCategory = helper.getModel("sub_category");
		User
        .findOne({
            email: req.userinfo.user.email,
            username: req.userinfo.user.username,
            user_type: req.userinfo.user.user_type,
        }, async function (err, user) {
            if (err) {

                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else {
                var subCategoryList = []
                if(user.uCategory)
                    subCategoryList = await SubCategory.find({class_type: user.uCategory});

                var _loadCategories = function (callback) {
                    var ClassType = helper.getModel("class_type");
                    ClassType
                        .find({}, null, {
                        sort: {
                            name: 1
                        }
                    })
                    .exec(callback);
                };

                _loadCategories(function (err, classCategoryList) {
                    if (err) {
                        req.flash("error_messages", makeMongooseErrorMsgArray(err));
                        return res.redirect("/host/activity-list");
                    }
                    else {
                        res.render('vendor/host-account', {
                            title: 'Activingo Edit Profile',
                            userinfo: req.userinfo,
                            userProfile: user,
                            classCategoryList: classCategoryList,
                            subCategoryList: subCategoryList,
                            error: false
                        });
                    }
                });
            }
        });
	});

	router.post('/account', async function(req, res, next) {
		var User = helper.getModel("user");
		var posted_data = {};
        posted_data.firstname = req.body.firstname;
        posted_data.lastname = req.body.lastname;
        posted_data.name = posted_data.firstname + " "+posted_data.lastname;
        posted_data.organizationName = req.body.organizationName;
        posted_data.uCategory = req.body.uCategory;
        posted_data.uSubCategory = req.body.uSubCategory;
        posted_data.phone = req.body.full;
        posted_data.country_code = req.body.country_code;
        posted_data.bio = req.body.bio;
        posted_data.address = req.body.address;
        posted_data.country = req.body.country;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        posted_data.feeToCustomer = req.body.feeToCustomer || 0.00;
        posted_data.newsletterSubscribed = req.body.newsletterSubscribed || false
        var user_id = req.body.user_id || 0;
        
        if(posted_data.address && posted_data.city && posted_data.state && posted_data.zip) {
            // Save Coordinates
            // const NodeGeocoder = require('node-geocoder');
     
            // const options = {
            //   provider: 'google',
             
            //   // Optional depending on the providers
            //   apiKey: 'AIzaSyDfeaUl6u3lXTtcxDJ6dGWMsV1Y6B6Kbi8', // for Mapquest, OpenCage, Google Premier
            //   formatter: null // 'gpx', 'string', ...
            // };
             
            // const geocoder = NodeGeocoder(options);
            // var address = posted_data.address.replace(/ /g,"+");
            // var city = posted_data.city.replace(/ /g,"+");
            // var state = posted_data.state.replace(/ /g,"+");
            // var zip = posted_data.zip.replace(/ /g,"+");
            // // Using callback
            // const result = await geocoder.geocode(address+"+"+city+"+"+state+"+"+zip);
            
            // posted_data.latitude = result[0].latitude
            // posted_data.longitude = result[0].longitude

            posted_data.latitude = 10
            posted_data.longitude = 10
        }
        console.log("posted_data", posted_data);

        var _updateUserProfile = function () {
            if (!user_id) {
            	console.log("user_id", posted_data);
                //add new Influencer...
                req.flash("error_messages", "User id is missing, please try again.");
                res.redirect("/");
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
                                req.flash("error_messages", makeMongooseErrorMsgArray(errors));
                                return res.redirect(req.header("Referer"));
                            } else {
                            	console.log("dbres", posted_data);
                                req.flash("success_messages", "Your profile has been updated successfully.");
                                return res.redirect(req.header("Referer"));
                            }
                        });
                    }
                });
            }
        }

        if (req.files && req.files.length) {
            var base_folder = path.join(path.dirname(require.main.filename), "public/uploads/users");
            _uploadFiles(req, base_folder, posted_data.name.replace(/[^a-zA-Z0-9]/g, "_") + "_", function (succeeded, failed, fields) {
                if (!succeeded.length) {
                    // Error
                    req.flash("error_messages", "failed to upload all files.");
                    return res.redirect(req.originalUrl);
                } else {
                    if (typeof fields.image != "undefined" && fields.image) {
                        posted_data.image = fields
                            .image
                            .shift();
                    }

                    posted_data.video = "";

                    _updateUserProfile();
                }
            }, function (err, fieldname, eventtype, newvalue) {
                //pd 2
                var id = user_id;

                if (!err) {
                    console.log("Callback2 called", fieldname, eventtype, newvalue);
                    if (fieldname == "video") {
                        var o = {};

                        if (eventtype == "converted") {
                            o.uncompressed = false;
                        }
                        if (eventtype == "uploaded") {
                            o.local_video = false;
                            o.video_mime = "";
                        }
                        if (newvalue) {
                            o.video = newvalue;
                        }

                        User.updateOne({
                            _id: id
                        }, {
                            $set: o
                        }, {}, function (err, dbres) {
                            // TODO: error handling
                            if (err) 
                                console.log("Error in updating", err);
                            else 
                                console.log("update2", dbres);
                            }
                        );
                    }
                }
            }, user_id);
        } else {
            _updateUserProfile();
        }
	})

    /**
        @@ Update Social Links
    **/

    router.post('/update_social_links', function(req, res, next) {
        var User = helper.getModel("user");
        var posted_data = {};
        posted_data.facebook_link = req.body.facebook_link;
        posted_data.twitter_link = req.body.twitter_link;
        posted_data.insta_link = req.body.insta_link;
        posted_data.linkedin_link = req.body.linkedin_link;
        posted_data.youtube_link = req.body.youtube_link;
        var user_id = req.body.host_id || 0;
        console.log("posted_data", posted_data);
        var _updateUserSocialProfile = function () {
            if (!user_id) {                
                //add new Influencer...
                res.json({
                    error: true,
                    message: "User id is missing, please try again",
                    responseCode: 0
                });
                res.end();
                return;
            }
            else {
                // Update case...
                User
                .findOne({_id: user_id, status: true})
                .exec(function (err, userInfo) {
                    if (err) {
                        res.json({
                            error: true,
                            message: "Failed to get user information: "+err,
                            responseCode: 0
                        });
                        res.end();
                        return;
                    } else {
                        userInfo = Object.assign(userInfo, posted_data);

                        userInfo.save(function (errors, dbres) {
                            if (errors) {
                                res.json({
                                    error: true,
                                    message: "Something went wrong, please try again: "+errors,
                                    responseCode: 0
                                });
                                res.end();
                                return;                                
                            } else {
                                res.json({
                                    error: false,
                                    message: 'Your Social Links has been updated successfully',
                                    result: userInfo,
                                    responseCode: 1
                                });
                                res.end();
                                return;
                            }
                        })
                    }
                })
            }
        }
        _updateUserSocialProfile();
    })
    
    router.post('/update_password', function(req, res, next) {
        var User = helper.getModel("user");
        var posted_data = {};
        var oldPassword = req.body.old_password;
        var newPassword = req.body.new_password;
        var confirmPassword = req.body.confirm_password;
        var user_id = req.body.uId;
    
        if(newPassword!=confirmPassword){
            res.json({
                error: true,
                message: "Password doesn't match.",
                responseCode: 0
            });
            res.end();
            return;
        }
        var _updateUserPassword = function () {
            if (!user_id) {
                res.json({
                    error: true,
                    message: "User id is missing, please try again",
                    responseCode: 0
                });
                res.end();
                return;
            }
            else {
                // Update case...
                User
                .findOne({_id: user_id, password: helper.password(oldPassword), status: true})
                .exec(function (err, userInfo) {
                    if (err) {
                        res.json({
                            error: true,
                            message: "Something went wrong, please try again",
                            responseCode: 0
                        });
                        res.end();
                        return;
                    } else {
                        if(!userInfo){
                            res.json({
                                error: true,
                                message: "Your current password is wrong.",
                                responseCode: 0
                            });
                            res.end();
                            return;
                        }
                        posted_data.password = helper.password(newPassword)
                        console.log("userInfo", posted_data);
                        userInfo = Object.assign(userInfo, posted_data);

                        userInfo.save(function (errors, dbres) {
                            if (errors) {
                                res.json({
                                    error: true,
                                    message: "Something went wrong, please try again",
                                    responseCode: 0
                                });
                                res.end();
                                return;
                                
                            } else {
                                res.json({
                                    error: false,
                                    message: "Your password has been updated successfully.",
                                    responseCode: 1
                                });
                                res.end();
                                return;
                            }
                        });
                    }
                });
            }
        }
        _updateUserPassword();
    })

	// Redirect to Login if root 
	router.get('/profile', function(req, res, next) {
		res.render('vendor/host-profile', {
	        title: 'Activingo Host Profile',
	        userinfo: req.userinfo,
	        error: false
	    });
	});

    router.get('/dashboard', function(req, res, next) {
        res.render('vendor/dashboard', {
            title: 'Activingo Dashboard',
            userinfo: req.userinfo,
            error: false
        });
    });

	// Redirect to Login if root 
	router.get('/add-activity', function(req, res, next) {
        var User = helper.getModel("user");
        var Settings = helper.getModel("setting");

        var _loadSettings = function(conditions, callback){
            Settings
            .findOne(conditions)
            .sort({"created_at":-1})
            .exec(callback);
        }


        var _loadCategories = function (callback) {
            var ClassType = helper.getModel("class_type");
            ClassType
                .find({}, null, {
                sort: {
                    name: 1
                }
            })
            .exec(callback);
        };

        _loadCategories(function (err, classCategoryList) {
            if (err) {
                req.flash("error_messages", makeMongooseErrorMsgArray(err));
                return res.redirect("/host/activity-list");
            }
            else {
                User
                .findOne({
                    email: req.userinfo.user.email,
                    username: req.userinfo.user.username,
                    user_type: req.userinfo.user.user_type,
                }, function (err, user) {
                    if (err) {

                        req.flash("error_messages", "Something went wrong, please try again: " + err);
                        return res.redirect("/");
                    } else {
                        var conditions = {  };
                        _loadSettings(conditions, function(errors, settings) {
                            res.render('vendor/add-activity', {
                                title: 'Activingo Add Activity',
                                userinfo: req.userinfo,
                                userProfile: user,
                                settings: settings,
                                classCategoryList: classCategoryList,
                                error: false
                            });
                        })            
                    }
                });
            }
        })
	});
    
    router.get('/shivam', async function(req, res, next){
        const NodeGeocoder = require('node-geocoder');
 
        const options = {
          provider: 'google',
         
          // Optional depending on the providers
          apiKey: 'AIzaSyAl1LIqFg4Tr_i2SaC73zgLLSqCDxy-i64', // for Mapquest, OpenCage, Google Premier
          formatter: null // 'gpx', 'string', ...
        };
         
        const geocoder = NodeGeocoder(options);
         
        // Using callback
        const result = await geocoder.geocode('2560+E.+PHILADELPHIA+ST+ONTARIO+CA');

        res.json(result);
        return res.end();

    })

    router.post('/add-activity', async function(req, res, next) {

        var User = helper.getModel("user");
        var posted_data = {};

        posted_data.name = req.body.name;
        posted_data.short_name = req.body.short_name;
        posted_data.slug = helper.slugify(posted_data.short_name);
        posted_data.activity_category = req.body.activity_category;
        posted_data.activity_subcategory = req.body.activity_subcategory;
        posted_data.user_id = req.body.user_id;
        posted_data.amount = req.body.amount;
        posted_data.activity_type = req.body.activity_type;
        posted_data.format = req.body.format;
        posted_data.ageFrom = req.body.ageFrom;
        posted_data.ageTo = req.body.ageTo;
        posted_data.description = req.body.description;
        posted_data.schedule = req.body.schedule;
        posted_data.requirements = req.body.requirements;
        posted_data.refund_policy = req.body.refund_policy;
        posted_data.how_it_works = req.body.how_it_works;
        posted_data.downloadableURL = req.body.downloadableURL || "";
        posted_data.is_featured = req.body.is_featured || false;
        posted_data.address = req.body.address;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        posted_data.HSN_CODE = req.body.HSN_CODE;
        posted_data.recurring = false;
        posted_data.isShipping = req.body.isShipping || false;
        posted_data.isPickedUp = req.body.isPickedUp || false;
        posted_data.shipping_amount = req.body.shipping_amount || 0;
        posted_data.handling_amount = req.body.handling_amount || 0;
        posted_data.quantity = req.body.quantity;
        posted_data.ageGroupType = req.body.ageGroupType;
        posted_data.how_it_works_options = req.body.howItWorksForVirtual;

        if(posted_data.ageGroupType && posted_data.ageGroupType=="all-ages"){
            posted_data.ageGroup = 'all';
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-range"){
            posted_data.ageGroup = posted_data.ageFrom+'-'+posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-or-older"){
            posted_data.ageGroup = req.body.ageGroup;
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }

        // console.log("posted_data", posted_data);
        // res.json(posted_data);
        // return;

        var ActivitySchedule = helper.getModel("activity");
        var newActivitySchedule = new ActivitySchedule(posted_data);

        var _saveActivity = function () {
                        
            newActivitySchedule.save(function (errors, dbres) {
                if (errors) {
                    console.log("Error", errors)
                    req.flash("error_messages", makeMongooseErrorMsgArray(errors));
                    return res.redirect(req.originalUrl);
                } else {
                    req.flash("success_messages", "Product has been added successfully.");
                    return res.redirect("/host/activity-list");
                }
            });
        };

        if (req.files && req.files.length) {
            var base_folder = path.join(path.dirname(require.main.filename), "public/uploads/activity");
            _uploadFiles(req, base_folder, posted_data.name.replace(/[^a-zA-Z0-9]/g, "_") + "_", function (succeeded, failed, fields) {
                if (!succeeded.length) {
                    // Error
                    req.flash("error_messages", makeMongooseErrorMsgArray({message: "failed to upload all files"}));
                    return res.redirect(req.originalUrl);
                } else {
                    if (typeof fields.image != "undefined" && fields.image) {
                        newActivitySchedule.image = fields
                            .image
                            .shift();
                    }
                    if (typeof fields.downloadableFile != "undefined" && fields.downloadableFile) {
                        newActivitySchedule.downloadableFile = fields
                            .downloadableFile
                            .shift();
                    }

                    if (typeof fields.images != 'undefined') {
                        newActivitySchedule.images = fields.images;
                    } else {
                        newActivitySchedule.images = [];
                    }

                    newActivitySchedule.video = "";

                    _saveActivity();
                }
            }, function (err, fieldname, eventtype, newvalue) {
                //pd 2
                var id = newActivitySchedule._id;

                if (!err) {
                    console.log("Callback2 called", fieldname, eventtype, newvalue);
                    if (fieldname == "video") {
                        var o = {};

                        if (eventtype == "converted") {
                            o.uncompressed = false;
                        }
                        if (eventtype == "uploaded") {
                            o.local_video = false;
                            o.video_mime = "";
                        }
                        if (newvalue) {
                            o.video = newvalue;
                        }

                        ActivitySchedule.updateOne({
                            _id: id
                        }, {
                            $set: o
                        }, {}, function (err, dbres) {
                            // TODO: error handling
                            if (err) 
                                console.log("Error in updating", err);
                            else 
                                console.log("update2", dbres);
                            }
                        );
                    }
                }
            }, posted_data.user_id);
        } else {
            _saveActivity();
        }

    });

    /**
        @@ Update Activity
    **/

    // Redirect to Login if root 
    router.get('/edit-activity/:id', async function(req, res, next) {
        var Activity = helper.getModel("activity");
        var SubCategory = helper.getModel("sub_category");
        var Settings = helper.getModel("setting");
        var activity_id = req.params.id;
        var user_id = req.userinfo.user._id;

        var _loadCategories = function (callback) {
            var ClassType = helper.getModel("class_type");
            ClassType
                .find({}, null, {
                sort: {
                    name: 1
                }
            })
            .exec(callback);
        };

        var settings = await Settings.findOne({}).sort({"created_at":-1});

        var activity_detail = await Activity.findOne({_id: activity_id, user_id: user_id});
        if(activity_detail){
            var subCategoryList = await SubCategory.find({class_type: activity_detail.activity_category[0]});

            _loadCategories(function (err, classCategoryList) {
                if (err) {
                    req.flash("error_messages", makeMongooseErrorMsgArray(err));
                    return res.redirect("/host/activity-list");
                }
                else {
                    res.render('vendor/edit-activity', {
                        title: 'Activingo Update Activity',
                        userinfo: req.userinfo,
                        activity_detail: activity_detail,
                        classCategoryList: classCategoryList,
                        subCategoryList: subCategoryList,
                        settings: settings,
                        error: false
                    });
                }
            })            
        }else{
            req.flash("error_messages", "Activity doesn't exist.");
            return res.redirect("/host/activity-list");
        }
    });

    router.post('/edit-activity/:id', async function(req, res, next) {

        var posted_data = {};

        posted_data.name = req.body.name;
        posted_data.short_name = req.body.short_name;
        posted_data.duration = req.body.duration;
        posted_data.duration_type = req.body.duration_type;
        posted_data.slug = helper.slugify(posted_data.name);
        posted_data.activity_category = req.body.activity_category;
        posted_data.activity_subcategory = req.body.activity_subcategory;
        posted_data.user_id = req.body.user_id;
        posted_data.amount = req.body.amount;
        posted_data.format = req.body.format;
        posted_data.HSN_CODE = req.body.HSN_CODE;
        posted_data.activity_type = req.body.activity_type;
        posted_data.ageFrom = req.body.ageFrom;
        posted_data.ageTo = req.body.ageTo;
        posted_data.description = req.body.description;
        posted_data.schedule = req.body.schedule;
        posted_data.requirements = req.body.requirements;
        posted_data.refund_policy = req.body.refund_policy;
        posted_data.how_it_works = req.body.how_it_works;
        posted_data.is_featured = req.body.is_featured || false;
        posted_data.downloadableURL = req.body.downloadableURL || "";
        posted_data.address = req.body.address;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        posted_data.recurring = false;
        posted_data.isShipping = req.body.isShipping || false;
        posted_data.isPickedUp = req.body.isPickedUp || false;
        posted_data.shipping_amount = req.body.shipping_amount || 0;
        posted_data.handling_amount = req.body.handling_amount || 0;
        posted_data.quantity = req.body.quantity;
        posted_data.ageGroupType = req.body.ageGroupType;
        posted_data.weekday = req.body.weekday;

        posted_data.activity_nature = req.body.activity_nature || "";
        if(posted_data.activity_nature==3) posted_data.recurring = true;
       
        if(posted_data.activity_type==1 || posted_data.activity_type==2){
            posted_data.how_it_works_options = req.body.howItWorksForVirtual;
        }else{
            posted_data.how_it_works_options = req.body.howItWorksForDownloadable;
        }
        if(posted_data.ageGroupType && posted_data.ageGroupType=="all-ages"){
            posted_data.ageGroup = 'all';
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-range"){
            posted_data.ageGroup = posted_data.ageFrom+'-'+posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-or-older"){
            posted_data.ageGroup = req.body.ageGroup;
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }

        if(posted_data.activity_type==2) {
            // Save Coordinates
            // const NodeGeocoder = require('node-geocoder');
     
            // const options = {
            //   provider: 'google',
             
            //   // Optional depending on the providers
            //   apiKey: 'AIzaSyDfeaUl6u3lXTtcxDJ6dGWMsV1Y6B6Kbi8', // for Mapquest, OpenCage, Google Premier
            //   formatter: null // 'gpx', 'string', ...
            // };
             
            // const geocoder = NodeGeocoder(options);
             
            // var address = posted_data.address.replace(/ /g,"+");
            // var city = posted_data.city.replace(/ /g,"+");
            // var state = posted_data.state.replace(/ /g,"+");
            // // Using callback
            // const result = await geocoder.geocode(address+"+"+city+"+"+state);


            // var latitude = result[0].latitude
            // var longitude = result[0].longitude

            var latitude = 10
            var longitude = 10

            posted_data.geoLocation  = { type: "Point", coordinates: [ longitude, latitude ] };
        }

        var user_id = req.body.user_id;
        var activityUrlId = req.params.id;
        var activity_id = req.body.activity_id;
        if(activityUrlId!==activity_id){
            req.flash("error_messages", "You are not authorized user to update this product.");
            return res.redirect("/host/activity-list");
        }

        console.log("posted_data", posted_data)
        var ActivitySchedule = helper.getModel("activity");
        var newActivitySchedule = new ActivitySchedule(posted_data);

        var _updateActivity = function () {
            ActivitySchedule
            .updateOne({
                _id: activity_id
            }, {
                $set: posted_data
            }, function (errors, numAffected) {
                if (errors) {
                    req.flash("error_messages", makeMongooseErrorMsgArray(errors));
                    return res.redirect(req.originalUrl);
                } else {
                    req.flash("success_messages", "Product detail has been updated successfully.");
                    return res.redirect("/host/activity-list");
                }
            })
        };

        if (req.files && req.files.length) {
            var base_folder = path.join(path.dirname(require.main.filename), "public/uploads/activity");
            _uploadFiles(req, base_folder, posted_data.name.replace(/[^a-zA-Z0-9]/g, "_") + "_", function (succeeded, failed, fields) {
                if (!succeeded.length) {
                    // Error
                    req.flash("error_messages", makeMongooseErrorMsgArray({message: "failed to upload all files"}));
                    return res.redirect(req.originalUrl);
                } else {
                    if (typeof fields.image != "undefined" && fields.image) {
                        posted_data.image = fields
                            .image
                            .shift();
                    }

                    if (typeof fields.downloadableFile != "undefined" && fields.downloadableFile) {
                        posted_data.downloadableFile = fields
                            .downloadableFile
                            .shift();
                    }

                    posted_data.video = "";

                    _updateActivity();
                }
            }, function (err, fieldname, eventtype, newvalue) {
                //pd 2
                var id = activity_id;

                if (!err) {
                    console.log("Callback2 called", fieldname, eventtype, newvalue);
                    if (fieldname == "video") {
                        var o = {};

                        if (eventtype == "converted") {
                            o.uncompressed = false;
                        }
                        if (eventtype == "uploaded") {
                            o.local_video = false;
                            o.video_mime = "";
                        }
                        if (newvalue) {
                            o.video = newvalue;
                        }

                        ActivitySchedule.updateOne({
                            _id: id
                        }, {
                            $set: o
                        }, {}, function (err, dbres) {
                            // TODO: error handling
                            if (err) 
                                console.log("Error in updating", err);
                            else 
                                console.log("update2", dbres);
                            }
                        );
                    }
                }
            }, user_id);
        } else {
            _updateActivity();
        }
    });
    

    router.get("/delete-activity/:id", async function (req, res, next) {
        var ActivitySchedule = helper.getModel("activity");
        var conditions = {
            _id: req.params.id
        };

        var removedActivity = await ActivitySchedule.findOneAndRemove(conditions);

        req.flash("success_messages", "Activity has been deleted successfully.");
        return res.redirect("/host/activity-list");
    });

    /**
        @@ Uplaod Activity Medias
        @@ Upload Gallery Images
    **/

    router.post("/uploadActivityMedia", async (req, res)=>{

        var ActivitySchedule = helper.getModel("activity");
        var activityTitle =  req.body.activity_title;
        var posted_data = {};
        var activityId = req.body.activity_id;
        var removed_image = req.body.removed_image;
        var imageIndex = req.body.imageIndex;
        console.log("activityId", activityId)
        console.log("imageIndex", imageIndex)
        var activity_detail = await ActivitySchedule.findOne({_id: activityId});

        if (req.files && req.files.length) {
            var base_folder = path.join(path.dirname(require.main.filename), "public/uploads/activity");
            _uploadFiles(req, base_folder, activityTitle.replace(/[^a-zA-Z0-9]/g, "_") + "_", async function (succeeded, failed, fields) {
                if (!succeeded.length) {
                    // Error
                    res.status(400);
                    res.json({error: true, message: "Something went wrong, please try again"});
                    return res.end();
                } else {

                    if (typeof fields.images != 'undefined' && fields.images) {
                        posted_data.images = fields.images;
                        var uploadedImage = fields.images[0];
                        if (activity_detail.images && activity_detail.images.length) {
                            var oldImages = activity_detail.images;
                            oldImages.push(uploadedImage);
                            posted_data.images = oldImages;
                        }

                        let updatedActivity = await ActivitySchedule.findOneAndUpdate({_id: activityId}, posted_data, {
                          new: true
                        });

                        res.status(200);
                        res.json({error: false, message: "Success", images: updatedActivity.images, new_image: uploadedImage, imageIndex: posted_data.images.indexOf(uploadedImage)});
                        return res.end();
                    }else{
                        res.status(400);
                        res.json({error: true, message: "Something went wrong, please try again"});
                        return res.end();
                    }
                }
            });
        } else {
            if(removed_image){
                removedImageArray = removed_image.split(/\.(?=[^\.]+$)/);
                var removedFiles = [ removed_image, removedImageArray[0]+'_h300'+'.'+removedImageArray[1], removedImageArray[0]+'_h500'+'.'+removedImageArray[1], removedImageArray[0]+'_h600'+'.'+removedImageArray[1], removedImageArray[0]+'_thumb'+'.'+removedImageArray[1] ];
                var baseFolder = path.join(path.dirname(require.main.filename), "public/uploads/activity");
                console.log("removedFiles", removedFiles)
                activity_detail.images.splice(imageIndex, 1);
                await activity_detail.save();
                await removeFiles(removedFiles, baseFolder);
                res.status(200);
                res.json({error: false, message: "Success", basepath: `${config.base_url}uploads/activity`, images: activity_detail.images});
                return res.end();
            }else{
                res.status(400);
                res.json({error: true, message: "Something went wrong, please try again"});
                return res.end();
            }
        }
    });

    router.post("/getSubCategories", function(req, res, next) {
        
        var category_id = req.body.category_id || "";
        var ClassType = helper.getModel("class_type");
        var SubCategory = helper.getModel("sub_category");
        var _loadSubCategories = function(condition, callback) {
            SubCategory.find(condition, null, { sort: { name: 1 } }).exec(callback);
        };
        var t_cond = { class_type: category_id };
        _loadSubCategories(t_cond, function(
            error,
            subCategoryList
        ) {
            if (error) {
                res.json({
                    error: true,
                    message:"something went wrong, please try again" +error,
                    responseCode: 0
                });
                res.end();
                return;
            } else {

                res.json({
                    error: false,
                    message: "Success",
                    sub_categories: subCategoryList,
                    responseCode: 1
                });
                res.end();
                return;
            }
        });
    });

    router.get('/copy-activity/:id', async function(req, res, next) {
        var Activity = helper.getModel("activity");
        var SubCategory = helper.getModel("sub_category");
        var Settings = helper.getModel("setting");
        var activity_id = req.params.id;
        var user_id = req.userinfo.user._id;

        var _loadCategories = function (callback) {
            var ClassType = helper.getModel("class_type");
            ClassType
                .find({}, null, {
                sort: {
                    name: 1
                }
            })
            .exec(callback);
        };

        var settings = await Settings.findOne({}).sort({"created_at":-1});

        var activity_detail = await Activity.findOne({_id: activity_id, user_id: user_id});

        var subCategoryList = await SubCategory.find({class_type: activity_detail.activity_category[0]});

        _loadCategories(function (err, classCategoryList) {
            if (err) {
                req.flash("error_messages", makeMongooseErrorMsgArray(err));
                return res.redirect("/host/activity-list");
            }
            else {
                activity_detail = activity_detail.toObject();
                activity_detail.name = "Copy of "+activity_detail.name;
                res.render('vendor/copy-activity', {
                    title: 'Activingo Update Activity',
                    userinfo: req.userinfo,
                    activity_detail: activity_detail,
                    classCategoryList: classCategoryList,
                    subCategoryList: subCategoryList,
                    settings: settings,
                    error: false
                });
            }
        })
    });

    router.post('/copyActivity', async function(req, res, next) {

        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var posted_data = {};
        var new_start_date = new Date(req.body.start_date);
        var new_end_date = new Date(req.body.end_date);

        var new_start_date_time = new_start_date.getTime();
        var new_end_date_time = new_end_date.getTime();
        var copiedFromActivityId = req.body.activity_id;

        posted_data.name = req.body.name;
        posted_data.short_name = req.body.short_name;
        posted_data.duration = req.body.duration;
        posted_data.duration_type = req.body.duration_type;
        posted_data.start_time = req.body.start_time;
        posted_data.end_time = req.body.end_time;
        posted_data.slug = helper.slugify(posted_data.name);
        posted_data.activity_category = req.body.activity_category;
        posted_data.activity_subcategory = req.body.activity_subcategory;
        posted_data.user_id = req.body.user_id;
        posted_data.amount = req.body.amount;
        posted_data.format = req.body.format;
        posted_data.activity_type = req.body.activity_type;
        posted_data.ageFrom = req.body.ageFrom;
        posted_data.ageTo = req.body.ageTo;
        posted_data.description = req.body.description;
        posted_data.schedule = req.body.schedule;
        posted_data.requirements = req.body.requirements;
        posted_data.refund_policy = req.body.refund_policy;
        posted_data.how_it_works = req.body.how_it_works;
        posted_data.is_featured = req.body.is_featured || false;
        posted_data.start_date = new_start_date_time;
        posted_data.end_date = new_end_date_time;
        posted_data.timezone = req.body.timezone;
        posted_data.downloadableURL = req.body.downloadableURL || "";
        posted_data.address = req.body.address;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        posted_data.recurring = false;
        posted_data.isShipping = req.body.isShipping || false;
        posted_data.isPickedUp = req.body.isPickedUp || false;
        posted_data.shipping_amount = req.body.shipping_amount || 0;
        posted_data.handling_amount = req.body.handling_amount || 0;
        posted_data.ageGroupType = req.body.ageGroupType;
        posted_data.weekday = req.body.weekday;

        posted_data.activity_nature = req.body.activity_nature || "";
        if(posted_data.activity_nature==3) posted_data.recurring = true;
        posted_data.splitPayCycle = req.body.splitPayCycle || "";
        posted_data.splitPayFrequency = req.body.splitPayFrequency;
        posted_data.acceptProRate = req.body.acceptProRate || false;
        posted_data.schedule_length = req.body.schedule_length;
        posted_data.recurrence = req.body.recurrence;
        posted_data.recurringFrequency = req.body.recurringFrequency;
        posted_data.subscription_price = req.body.subscription_price;
        posted_data.subscription_period = req.body.subscription_period;
        posted_data.subscription_period_interval = req.body.subscription_period_interval;

        posted_data.isHoliday = req.body.isHoliday || false;
        posted_data.holidayName = req.body.holidayName || "";
        posted_data.isOccasion = req.body.isOccasion || false;
        posted_data.occasionName = req.body.occasionName || "";
        posted_data.image = req.body.image || "";
        posted_data.downloadableFile = req.body.downloadableFile || "";

        if(posted_data.activity_type==1 || posted_data.activity_type==2){
            posted_data.how_it_works_options = req.body.howItWorksForVirtual;
        }else{
            posted_data.how_it_works_options = req.body.howItWorksForDownloadable;
        }

        if(posted_data.ageGroupType && posted_data.ageGroupType=="all-ages"){
            posted_data.ageGroup = 'all';
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-range"){
            posted_data.ageGroup = posted_data.ageFrom+'-'+posted_data.ageTo;
        }else if(posted_data.ageGroupType && posted_data.ageGroupType=="age-or-older"){
            posted_data.ageGroup = req.body.ageGroup;
            delete posted_data.ageFrom;
            delete posted_data.ageTo;
        }

        var alreadyExists = await ActivitySchedule.findOne({slug: posted_data.slug});
        if(alreadyExists){
            req.flash("error_messages", "There is already an activity with the same name, please change name and try again");
            return res.redirect("/host/copy-activity/"+copiedFromActivityId);
        }

        if(posted_data.activity_type==2) {
            // Save Coordinates
            // const NodeGeocoder = require('node-geocoder');
     
            // const options = {
            //   provider: 'google',
             
            //   // Optional depending on the providers
            //   apiKey: 'AIzaSyDfeaUl6u3lXTtcxDJ6dGWMsV1Y6B6Kbi8', // for Mapquest, OpenCage, Google Premier
            //   formatter: null // 'gpx', 'string', ...
            // };
             
            // const geocoder = NodeGeocoder(options);
             
            // var address = posted_data.address.replace(/ /g,"+");
            // var city = posted_data.city.replace(/ /g,"+");
            // var state = posted_data.state.replace(/ /g,"+");
            // // Using callback
            // const result = await geocoder.geocode(address+"+"+city+"+"+state);


            // var latitude = result[0].latitude
            // var longitude = result[0].longitude

            var latitude = 10
            var longitude = 10

            posted_data.geoLocation  = { type: "Point", coordinates: [ longitude, latitude ] };
        }

        // console.log("posted_data", posted_data);
        // res.json(posted_data);
        // return;

        var newActivitySchedule = new ActivitySchedule(posted_data);

        var _saveActivity = function () {
                        
            newActivitySchedule.save(function (errors, dbres) {
                if (errors) {
                    console.log("Error", errors)
                    req.flash("error_messages", makeMongooseErrorMsgArray(errors));
                    return res.redirect(req.originalUrl);
                } else {
                    req.flash("success_messages", "Activity has been copied successfully.");
                    return res.redirect("/host/activity-list");
                }
            });
        };

        if (req.files && req.files.length) {
            var base_folder = path.join(path.dirname(require.main.filename), "public/uploads/activity");
            _uploadFiles(req, base_folder, posted_data.name.replace(/[^a-zA-Z0-9]/g, "_") + "_", function (succeeded, failed, fields) {
                if (!succeeded.length) {
                    // Error
                    req.flash("error_messages", makeMongooseErrorMsgArray({message: "failed to upload all files"}));
                    return res.redirect(req.originalUrl);
                } else {
                    if (typeof fields.image != "undefined" && fields.image) {
                        newActivitySchedule.image = fields
                            .image
                            .shift();
                    }
                    if (typeof fields.downloadableFile != "undefined" && fields.downloadableFile) {
                        newActivitySchedule.downloadableFile = fields
                            .downloadableFile
                            .shift();
                    }

                    if (typeof fields.images != 'undefined') {
                        newActivitySchedule.images = fields.images;
                    } else {
                        newActivitySchedule.images = [];
                    }

                    newActivitySchedule.video = "";

                    _saveActivity();
                }
            }, function (err, fieldname, eventtype, newvalue) {
                //pd 2
                var id = newActivitySchedule._id;

                if (!err) {
                    console.log("Callback2 called", fieldname, eventtype, newvalue);
                    if (fieldname == "video") {
                        var o = {};

                        if (eventtype == "converted") {
                            o.uncompressed = false;
                        }
                        if (eventtype == "uploaded") {
                            o.local_video = false;
                            o.video_mime = "";
                        }
                        if (newvalue) {
                            o.video = newvalue;
                        }

                        ActivitySchedule.updateOne({
                            _id: id
                        }, {
                            $set: o
                        }, {}, function (err, dbres) {
                            // TODO: error handling
                            if (err) 
                                console.log("Error in updating", err);
                            else 
                                console.log("update2", dbres);
                            }
                        );
                    }
                }
            }, posted_data.user_id);
        } else {
            _saveActivity();
        }
    })

    router.get('/activity-list/:page*?', async function(req, res, next) {
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        var mongoose = require("mongoose");
        var conditions = { user_id: mongoose.Types.ObjectId(req.userinfo.user._id) };

        var mongoose = require("mongoose");
        var perPage = parseInt(process.env.PER_PAGE);
        var page = req.params.page || 1;

        var activityType= req.query.activity_type || "";

        if(activityType==="virtual"){
            conditions.activity_type = '1';
        } 
        if(activityType==="in-person"){
            conditions.activity_type = '2';
        }
        if(activityType==="downloadable"){
            conditions.activity_type = '3';
        }

        var totalActivities = await ActivitySchedule.count(conditions);

        // Sorting Feature
        var $sort = { created_at: -1 }
        var sort_type = "";
        if(req.query.sort && req.query.sort=='price-lower-to-higher'){
            $sort = { "amount": 1 }
            sort_type = req.query.sort;
        }
        if(req.query.sort && req.query.sort=='price-higher-to-lower'){
            $sort = { "amount": -1 }
            sort_type = req.query.sort;
        }
        if(req.query.sort && req.query.sort=='alphabetically'){
            $sort = { "name": 1 }
            sort_type = req.query.sort;
        }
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
                $unwind:"$user_data"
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
                    ratingAverage: "$ratingAverage",
                }
            },
            {
                $match: conditions
            },
            {
                "$sort": $sort
            },
            { $skip : perPage * page - perPage },
            { "$limit": perPage },            
            
        ]).exec(function(err, results) {
            if(err){
                console.log("error_messages", err);
                //....Error occured
                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/host/dashboard");
            }else{

                var pagination_html = "";
                var pages = Math.ceil(totalActivities / perPage);
                var i = Number(page) > 5
                    ? Number(page) - 4
                    : 1;
                for (; i <= Number(page) + 4 && i <= pages; i++) {
                    if (i == page) {
                        pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
                    } else {
                        var queryURL = '/host/activity-list/'+i;
                        if(activityType){
                            queryURL = '/host/activity-list/'+i+'?activity_type='+activityType
                        }
                        if(sort_type){
                            queryURL = '/host/activity-list/'+i+'?activity_type='+activityType+'&sort='+sort_type
                        }
                        pagination_html += '<li class="page-item"><a class="page-link" href="'+queryURL+'">' + i + "</a></li>";
                    }
                    if (i == Number(page) + 4 && i < pages) {
                        pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
                    }
                }
                var currentDate = new Date();
                var dt = new Date();
                currentDate.setHours(0,0,0,0);

                res.render('vendor/activity-list', {
                    title: 'Activingo Activity List',
                    userinfo: req.userinfo,
                    activityList: reformatActivity(results, currentDate),
                    currentDateTime: currentDate.getTime(),
                    current: page,
                    pages: pages,
                    pagination_html: pagination_html,
                    sort_type: sort_type,
                    activityType: activityType,
                    error: false
                });
            }
        })
    });

    router.get('/host-list', function(req, res, next) {
        var User = helper.getModel("user");
        User
        .findOne({
            email: req.userinfo.user.email,
            username: req.userinfo.user.username,
            user_type: req.userinfo.user.user_type,
        }, function (err, user) {
            if (err) {

                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else {
                res.render('vendor/host-list', {
                    title: 'Activingo Hosts List',
                    userinfo: req.userinfo,
                    userProfile: user,
                    error: false
                });
            }
        });
    });

    router.get('/order-history/:page*?', async function(req, res, next) {
        var User = helper.getModel("user");
        var Order = helper.getModel("order");
        var Activity = helper.getModel("activity");
        var mongoose = require("mongoose");
        var perPage = parseInt(process.env.PER_PAGE);
        var page = req.params.page || 1;
        var totalOrders = await Order.count({ "items.hostId" : mongoose.Types.ObjectId(req.userinfo.user._id) });
        Order.aggregate([
            {
                $lookup:{
                    from:"users",
                    localField:"user_id",
                    foreignField:"_id",
                    as:"user_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $unwind: "$items"
            },
            {
                $lookup:{
                    from:"activities",
                    localField:"items.activityId",
                    foreignField:"_id",
                    as:"item_activity"
                }
            },
            {
                $unwind: "$item_activity"
            },
            {
                $match: { "item_activity.user_id" : mongoose.Types.ObjectId(req.userinfo.user._id) }
            },
            {
                $group: {
                    _id: "$_id",
                    order_number: { $first: "$order_number" },
                    order_total: { $first: "$order_total" },
                    status: { $first: "$status" },
                    created_at: { $first: "$created_at" },
                    user_data: { $first: "$user_data" },
                    items: {
                        $push: {
                            _id: "$items._id",
                            activityId: "$items.activityId",
                            hostId: "$items.hostId",
                            quantity: "$items.quantity",
                            price: "$items.price",
                            total: "$items.total",
                            activity_name: "$item_activity.name",
                            activity_image: "$item_activity.image"
                        }
                    },
                    item_data: { $push: "$item_activity" }
                }
            },
            {
                $sort:{
                    "created_at": -1
                }
            },
            { $skip : perPage * page - perPage },
            { "$limit": perPage },
            
        ]).exec(function(err, results) {

            var pagination_html = "";
            var pages = Math.ceil(totalOrders / perPage);
            var i = Number(page) > 5
                ? Number(page) - 4
                : 1;
            for (; i <= Number(page) + 4 && i <= pages; i++) {
                if (i == page) {
                    pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
                } else {
                    pagination_html += '<li class="page-item"><a class="page-link" href="/host/order-history/' + i + '">' + i + "</a></li>";
                }
                if (i == Number(page) + 4 && i < pages) {
                    pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
                }
            }
            res.render('vendor/order-history', {
                title: 'Activingo Orders',
                userinfo: req.userinfo,
                orderList: results,
                current: page,
                pages: pages,
                pagination_html: pagination_html,
                error: false
            });

        });
    });

    router.get('/order-detail/:order_id/view', async function(req, res, next) {
        var User = helper.getModel("user");
        var Order = helper.getModel("order");
        var Activity = helper.getModel("activity");
        var mongoose = require("mongoose");
        var order_id = req.params.order_id || false;
        var hostDetail = await User.findOne({_id: mongoose.Types.ObjectId(req.userinfo.user._id) });
        Order.aggregate([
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
                    from:"activities",
                    localField:"items.activityId",
                    foreignField:"_id",
                    as:"item_data"
                }
            },
            {
                $unwind:"$user_data"
            },
            {
                $project:{
                    _id:"$_id",
                    order_id:"$_id",
                    order_number: "$order_number",
                    order_total: "$order_total",
                    payment_method: "$payment_method",
                    subTotal: "$subTotal",
                    taxTotal: "$taxTotal",
                    discountPrice: "$discountPrice",
                    how_it_works_options: "$how_it_works_options",
                    items: "$items",
                    status: "$status",
                    created_at:"$created_at",
                    user_data:"$user_data",
                    item_data: "$item_data"
                }
            },
            {
                $match: { "_id" : mongoose.Types.ObjectId(order_id), "items": { "$elemMatch": { "hostId": mongoose.Types.ObjectId(req.userinfo.user._id) } } }
            }
            
        ]).exec(function(err, result) {
            console.log(result) ; 
            if(result && result.length){

                res.render('vendor/order-detail', {
                    title: 'Activingo Order Detail',
                    userinfo: req.userinfo,
                    orderDetail: result[0],
                    isUserPremiumSubscribed: 1,
                    error: false
                });
            }else{
                res.render('vendor/order-detail', {
                    title: 'Activingo Order Detail',
                    userinfo: req.userinfo,
                    orderDetail: {},
                    isUserPremiumSubscribed: isUserPremiumSubscribed,
                    error: false
                });
            }
        })
    });

    router.get('/activity-calendar', async function(req, res, next) {
        var User = helper.getModel("user");
        var Booking = helper.getModel("booking");
        var ActivitySchedule = helper.getModel("activity");
        var moment =require('moment');
        var mongoose =require('mongoose');
        
        var bookingList = await Booking.aggregate([
            {
                $lookup:{
                    from:"activities",
                    localField:"activity_id",
                    foreignField:"_id",
                    as:"activity_data"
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
                $unwind:"$activity_data"
            },
            {
                $match: { "host_id" : mongoose.Types.ObjectId(req.userinfo.user._id) }
            },
            {
                $project:{
                    _id:"$_id",
                    activity_id:"$activity_data._id",
                    booking_id: "$booking_id",
                    title: "$activity_data.name",
                    slug: "$activity_data.slug",
                    amount: "$activity_data.amount",
                    booking_date:"$booking_date",
                    timezone: "$timezone",
                    timeSlot: "$timeSlot",
                    activity_type:"$activity_type",
                    customer_name: "$user_data.name",
                    customer_address: "$user_data.address",
                    customer_email: "$user_data.email",
                    customer_phone: "$user_data.phone",
                }
            },
            
        ]);

        const allBookings = bookingList.map(e => {

            var start = e.booking_date.toJSON().substr(0, 10);
            var time = e.timeSlot;
            time = time.split(' ');
            if(time[1]=="pm")
                var newtime = 12+parseInt(time[0]) + ":00";
            else
            var newtime = time[0] + ":00";

            console.log("newtime", newtime);

            var newdate = start + "T" + newtime;
            e.timezone = parseFloat(e.timezone) + 1; // Day Light Saving
            e.start = new Date(newdate).getTime() - ( parseFloat(e.timezone) * 60 * 60 * 1000 ) // Convert to UTC
            // e.start = new Date(e.start)
            var end = e.start + 30*60*1000;           
            e.end = end
            e.allDay = false
            return e;
        })

        res.render('vendor/activity-calendar', {
            title: 'Activingo Calendar',
            userinfo: req.userinfo,
            allBookings: allBookings,
            error: false
        });
    });

    router.get('/subscription', async function(req, res, next) {

        res.render('vendor/subscription', {
            title: 'Activingo Host Subscription',
            userinfo: req.userinfo,
            error: false
        });
    })

    router.get('/my-subscription', async function(req, res, next) {
        var User = helper.getModel("user");
        var user_detail = await User.findOne({_id: req.userinfo.user._id});

        res.render('vendor/my-subscription', {
            title: 'Activingo Host Subscription',
            userinfo: req.userinfo,
            user_detail: user_detail,
            error: false
        });
    })

    router.post('/createSubscription', async function(req, res, next){
        
        var posted_data = {};
        var user_id = req.body.user_id;
        posted_data.subscriptionPlanId = req.body.subscriptionPlanId;
        posted_data.subscriptionId = req.body.subscriptionID;
        posted_data.subscriptionPlanName = req.body.subscriptionPlanName;
        posted_data.subscriptionPlanPrice = req.body.subscriptionPlanPrice;
        var start = new Date();
        start.setHours(0);
        start.setMinutes(0);
        start.setSeconds(0);
        start.setMilliseconds(0);
        var endDate = new Date(new Date(start).getTime() + 30* 24 * 60 * 60 * 1000); // Add 30 Days to make end
        posted_data.subscriptionPlanStartDate = start;
        posted_data.subscriptionPlanEndDate = endDate;
        posted_data.subscriptionPlanStatus = 1; // Active

        posted_data.subscription = { orderID: req.body.orderID, paymentID: req.body.paymentID, billingToken: req.body.billingToken, subscriptionID: req.body.subscriptionID, facilitatorAccessToken: req.body.facilitatorAccessToken }
        var User = helper.getModel("user");
        User.updateOne({
            _id: user_id
        }, {
            $set: posted_data
        }, {}, function (err, dbres) {
            // TODO: error handling
            if(err){
                console.log("Error in updating", err);
                res.json({
                    error: true,
                    message: "Something went wrong, while updating host subscription",
                    responseCode: 0
                });
            }
            else{
                console.log("Subscription Update === ", dbres);
                res.json({
                    error: false,
                    message: "Subscription has been updated successfully",
                    updateSubscription: dbres,
                    responseCode: 1
                });
            }   
        })
    });

    router.get('/coupons', async (req, res)=>{
        var User = helper.getModel("user");
        var Coupon = helper.getModel("coupon");
        var user_detail = await User.findOne({_id: req.userinfo.user._id});
        console.log("user_id ", user_detail._id);
        var user_id = req.userinfo.user._id;
        var coupon_data = await Coupon.find({user_id: user_id});

        // console.log("user_id Coupon", coupon_data);

        res.render('vendor/coupons',{
            title: 'Activingo Host Coupons',
            userinfo: req.userinfo,
            user_detail: user_detail,
            coupon_info: coupon_data,
            error: false
        });
    });
    router.get('/addCoupon', async (req, res)=>{
        var User = helper.getModel("user");
        var Coupon = helper.getModel("coupon");
        var ActivitySchedule = helper.getModel("activity");
        var user_detail = await User.findOne({_id: req.userinfo.user._id});
        var Activity = await ActivitySchedule.find({user_id: req.userinfo.user._id});
       console.log("activity Data from  add coupon", Activity);

    // console.log("user_id ", user_detail._id)
    res.render('vendor/add-coupon',{
                title: 'Add Activingo Host Coupon',
                userinfo: req.userinfo,
                user_detail: user_detail,
                activity: Activity,
                error: false
            });
    });
    router.post("/addCoupon", async (req, res)=>{
       try {
        var User = helper.getModel("user");
        var Coupon = helper.getModel("coupon");
        
        var user_id = req.body.user_id;
        console.log("id", user_id);
        var coupon_data = new Coupon({
            user_id: user_id,
            title: req.body.title,
            description: req.body.description,
            discountType: req.body.discountType,
            amount: req.body.amount,
            expireDate: req.body.expireDate
        })
        console.log("data ", coupon_data);
        var saveCoupon = await coupon_data.save();
        console.log("Save coupon data",saveCoupon);
        req.flash("success_messages", "Coupon has been added successfully.");
            return res.redirect("/host/coupons");

       } catch (errors) {
        req.flash("error_messages", makeMongooseErrorMsgArray(errors));
        return res.redirect("/host/coupons");
             
       }
    });
    router.get('/coupon/:id/edit', async (req, res)=>{
        var User = helper.getModel("user");
        var Coupon = helper.getModel("coupon");
        var ActivitySchedule = helper.getModel("activity");
        var user_detail = await User.findOne({_id: req.userinfo.user._id});
       var cods = {
           _id: req.params.id
       };
       var Activity = await ActivitySchedule.find({user_id: req.userinfo.user._id});
       console.log("activity Data from coupon", Activity);
        await Coupon.findById(cods, (err, edit_info)=>{
            if(err || !edit_info){
                res.flash("error_messages", "Something went wrong, please try again: ", + err);
                return res.redirect("/host/coupons");
            }else{
                // console.log("user_id ", user_detail._id)
                res.render('vendor/edit-coupon',{
                    title: 'Edit Activingo Host Coupon',
                    userinfo: req.userinfo,
                    user_detail: user_detail,
                    edit_info: edit_info,
                    activity: Activity,
                    error: false
                });
            }
        })
    });

    router.post('/coupon/:id/edit', async (req, res)=>{
        try {
         var User = helper.getModel("user");
         var Coupon = helper.getModel("coupon");
         var _id = req.params.id;
         var user_id = req.body.user_id;
         console.log("id", user_id);
         var coupon_data =  {}; 
         
         coupon_data.user_id= user_id,
         coupon_data.title= req.body.title,
         coupon_data.description= req.body.description,
         coupon_data.discountType= req.body.discountType,
         coupon_data.amount= req.body.amount,
         coupon_data.expireDate= req.body.expireDate,
         coupon_data.forActivity = req.body.forActivity,
      
         console.log("data ", coupon_data);
         var editCoupon = await Coupon.findOneAndUpdate({_id: _id}, coupon_data)
         console.log("Edit coupon data",editCoupon);
         req.flash("success_messages", "Coupon has been updated successfully.");
             return res.redirect("/host/coupons");
     
        } catch (errors) {
         req.flash("error_messages", makeMongooseErrorMsgArray(errors));
         return res.redirect("/host/coupons");
              
        }
     });

     router.get("/coupon/:id/delete", async (req,res)=>{
        var Coupon = helper.getModel("coupon");
        var conds = {
            _id: req.params.id
        };
         await Coupon.findById(conds, (err, coupon_info)=>{
            if(err || !coupon_info){
                req.flash("error_message", "Something went wrong, please try again: " + err);
                return res.render(req.header("Referer") || "/host/coupons");
            }
            Coupon.deleteOne(conds, (err, removed)=>{
                if(err){
                    req.flash("error_message", "Something went wrong, please try again: " + err);
                return res.render(req.header("Referer") || "/host/coupons");
                }else {
                    req.flash("success_messages", "Coupon has been deleted successfully.");
                    return res.redirect("/host/coupons");
                }
            })
        })
     });
     router.get('/contact-support', function(req, res, next) {
        var User = helper.getModel("user");

        User
        .findOne({
            email: req.userinfo.user.email,
            username: req.userinfo.user.username,
            user_type: req.userinfo.user.user_type,
        }, function (err, user) {
            if (err) {

                req.flash("error_messages", "Something went wrong, please try again: " + err);
                return res.redirect("/");
            } else {
               res.render('vendor/contact-support', {
                    title: 'Activingo Contact Support',
                    userinfo: req.userinfo,
                    userProfile: user,
                    error: false
                });
            }
        });
    });


    router.post('/sendContactMessage', async (req, res, next)=> {
        var Contact = helper.getModel("contact");
        var posted_data = {}
        posted_data.name = req.body.name;
        posted_data.email = req.body.email;
        posted_data.subject = req.body.subject;
        posted_data.message = req.body.message;
        posted_data.type = 2 ; // Contact

        var newContact = new Contact(posted_data);
        var contactSave = await newContact.save();
        
        if(contactSave) {
            req.flash("success_messages", 'We have successfully received your message. Our team will contact you shortly.');
            return res.redirect("/host/contact-support");
        }else{
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect("/host/contact-support");
        }
    }); 

    router.post('/saveHostSupportBooking', async function(req, res, next){

        var Contact = helper.getModel("contact");
        var posted_data = {}
        posted_data.name = req.body.customerName;
        posted_data.email = req.body.customerEmail;
        posted_data.subject = req.body.customerSubject;
        posted_data.bookingdate = req.body.bookingdate;
        posted_data.bookingtime = req.body.bookingtime;
        posted_data.message = req.body.customerMessage;
        posted_data.type = 2 ;// Booking
        
        var newBooking = new Contact(posted_data);
        var bookingSave = await newBooking.save();
        
        if(bookingSave){
            req.flash("success_messages", 'We have successfully received your message. Our team will contact you shortly.');
            return res.redirect("/host/contact-support");
        }else {
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect("/host/contact-support");
        }
    });
    
    /**
        @@ Message Module
    **/
    
    router.get("/message", async (req, res)=>{
        try{
            var User = helper.getModel('user');
            var Message = helper.getModel('message');
             var populateQuery = [{
                 path: "user_id",
                 
             },
             {
                 path: "host_id",
                 
             },
            ];
            // var userInfo = await User.find({user_type: 1});

            var Order = helper.getModel("order");
            var Activity = helper.getModel("activity");
            var mongoose = require("mongoose");
            
            var myCustomer = await Order.aggregate([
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
                        from:"activities",
                        localField:"items.activityId",
                        foreignField:"_id",
                        as:"item_data"
                    }
                },
                {
                    $unwind:"$user_data"
                },
                {
                    $unwind: "$item_data"
                },
                
                {
                    $match: { "item_data.user_id" : mongoose.Types.ObjectId(req.userinfo.user._id) }
                },
                {
                     $group : {
                        _id : "$user_id",
                        name:{ $first:"$user_data.name" },
                        numberofrecords: { $sum: 1 }
                    }
                },
                {
                    $sort:{
                        "numberofrecords": -1
                    }
                }
            ]);
            var host_id = req.userinfo.user._id;
            var chatdata = await Message.find({host_id:host_id}).sort({created_at: -1}).populate(populateQuery);
            console.log("Host chat data", chatdata);
            res.render("vendor/message",{
                title: "Message",
                userinfo: req.userinfo,
                customerData: myCustomer,
                chat_info: chatdata,
                error: false
            })
        }
        catch (err){
            res.render('error', {
                title: 'Activingo Messages',
                error: true
            });
        }
    });

    router.post("/message", async (req, res)=>{
        try {
            var User =  helper.getModel("user");
            var Message = helper.getModel("message");
            var testmessage = req.body.testmessage;
            var sender_id = req.userinfo.user._id;
            var user_data = {};
            user_data.user_id = req.body.customer;
            user_data.host_id = req.body.host;
            user_data.message = req.body.message;
            user_data.sender_id = sender_id;
            user_data.user_type = 2;
            var userInfo = new Message(user_data);
            var savemessage = await userInfo.save();
            console.log("save Message from Host", savemessage);
            var hostDetail = await User.findOne({_id: user_data.host_id});
            var CustomerDetail = await User.findOne({_id: user_data.user_id});
            var messageViewURL = `${config.base_url}customer/message/`;
            var messageViewLink = '<a style="padding: 5px 10px; color: #ffffff; font-weight: 400;display: inline-block;text-decoration: none;font-size: 16px;line-height: 1.25em;border-color: #0a66c2; background-color: #0a66c2; border-radius: 34px; border-width: 1px; border-style: solid;" href="'+messageViewURL+'">View Message</a>';
            var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'message.html'));
            html_content = (html_content + "").replace("{{NAME}}", CustomerDetail.name).replace("{{SENDER_NAME}}", hostDetail.name).replace("{{LINK}}", messageViewLink);
            // Send EMAIL
            var mailOptions = {
                from: '"'+hostDetail.name+' via The Punjab Trading Company" <punjabtradco1999@gmail.com>', // sender address
                to: CustomerDetail.email,
                subject: hostDetail.firstname + " just messaged you",
                text: "New Message",
                html: html_content // html body
            };
            mailer.sendMail(mailOptions);

            if(testmessage == 2){
                req.flash("success_messages", "Message has been sent to customer successfully.");
                return res.redirect(req.header("Referer"));
            }else{
                res.redirect("/host/message");
            }
           
        } catch (err) {
            console.log("Host Send Message Error", err)
            res.render('error', {
                title: 'The Punjab Trading Company Messages',
                error: true
            });
        }
    });

    router.get("/message/:id/view", async (req, res)=>{
        try{
            var User = helper.getModel("user");
            var Message = helper.getModel('message');
            var host_id = req.userinfo.user._id;
            var userdata = await User.findOne({_id: req.params.id}, (err, data)=>{
                console.log("user name", data.name);
            });
            var hostdata = await User.findOne({_id: host_id}, (err, data)=>{
                console.log("host data", data.name);
            });
            console.log("host fname", hostdata.firstname);
            console.log("user fname", userdata.firstname);
            var messageInfo = await Message.find({host_id: host_id, user_id: req.params.id}).sort({created_at: +1});
            console.log("chat data", messageInfo);

            res.render('vendor/chat',{
                title: 'Chat Message',
                userinfo: req.userinfo,
                message_data: messageInfo,
                userdata: userdata,
                hostdata: hostdata,
                // chatdata: chataData,
                error: false
            })
        }catch (err) {
            res.render('error', {
                title: 'Activingo Messages',
                error: true
            });
        } 
    })


	// User Logout
	router.get('/logout', function(req, res, next) {
	    res.clearCookie('token');
	    req.session.reset();
	    return res.redirect('/login');
    })

	module.exports = router;

	// Optionally set a different controller name...this defaults to current file path, excluding base route dir path and file extension.
	// So, for a file, /routes/foo/bar/foobar.js, where /routes/ is base route dir, controller will default to foo/bar/foobar
	// Also, if some file is named index.js, then the full name is ignored, but the path is taken into consideration for defining controller name

	//module.exports.controller = "";
})();

