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
                        user_type: 1,
                    }, function (err, user) {
                    	console.log("user", user);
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

    router.get('/dashboard', function(req, res, next) {
        res.render('customer/dashboard', {
            title: 'Punjab Trading Company Dashboard',
            userinfo: req.userinfo,
            error: false
        });
    });

	// Redirect to Login if root 
	router.get('/account', async function(req, res, next) {
		var User = helper.getModel("user");
        var ClassType = helper.getModel("class_type");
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
                var categoryList  = await ClassType.find({}, null, { sort: { name: 1} });

                res.render('customer/account', {
			        title: 'Punjab Trading Company Edit Profile',
			        userinfo: req.userinfo,
			        userProfile: user,
                    categoryList: categoryList,
			        error: false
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
        posted_data.phone = req.body.phone;
        posted_data.country_code = req.body.country_code;
        posted_data.country = req.body.country;
        posted_data.address = req.body.address;
        posted_data.city = req.body.city;
        posted_data.state = req.body.state;
        posted_data.zip = req.body.zip;
        posted_data.newsletterSubscribed = req.body.newsletterSubscribed || false;
        posted_data.birthdate = req.body.birthdate || "";
        var user_id = req.body.user_id || 0;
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
            
            posted_data.latitude = result[0].latitude
            posted_data.longitude = result[0].longitude
        }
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

    router.post('/update_password', function(req, res, next) {
        var User = helper.getModel("user");
        var posted_data = {};
        var oldPassword = req.body.old_password;
        var newPassword = req.body.new_password;
        var confirmPassword = req.body.confirm_password;
        var user_id = req.body.customerId;
    
        if(newPassword!=confirmPassword){
            res.json({
                error: true,
                message: "Password doesn't match.",
                responseCode: 0
            });
            res.end();
            return;
        }
        var _updateCustomerPassword = function () {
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
                        posted_data.userFromOldWebsite = false;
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
        _updateCustomerPassword();
    })

    router.post('/update_interests', function(req, res, next) {
        var User = helper.getModel("user");
        var posted_data = {};
        var uInterests = req.body.uInterests || [ ];
        var user_id = req.body.custId;
    
        var _updateCustomerInterest = function () {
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
                User.updateOne({
                    _id: user_id
                }, {
                    $set: { uInterests: uInterests }
                }, {}, function (err, dbres) {
                    // TODO: error handling
                        if (err) {
                            res.json({
                                error: true,
                                message: "Something went wrong, please try again.",
                                responseCode: 0
                            });
                            res.end();
                            return;
                        }
                        else {
                            res.json({
                                error: false,
                                message: "Success",
                                responseCode: 1
                            });
                            res.end();
                            return;
                        }
                    }
                );
            }
        }
        _updateCustomerInterest();
    })

	// User Logout
	router.get('/logout', function(req, res, next) {
	    res.clearCookie('token');
	    req.session.reset();
	    return res.redirect('/login');
    })

    router.get('/managePaymentMethods', function(req, res, next) {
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
               res.render('customer/payment-method', {
                    title: 'Punjab Trading Company Manage Payment Method',
                    userinfo: req.userinfo,
                    userProfile: user,
                    error: false
                });
            }
        });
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
               res.render('customer/contact-support', {
                    title: 'Punjab Trading Company Contact Support',
                    userinfo: req.userinfo,
                    userProfile: user,
                    error: false
                });
            }
        });
    });


    router.post('/sendContactMessage', async function(req, res, next) {
        var Contact = helper.getModel("contact");
        var posted_data = {}
        posted_data.name = req.body.name;
        posted_data.email = req.body.email;
        posted_data.subject = req.body.subject;
        posted_data.message = req.body.message;
        posted_data.type = 1 ; // Contact

        var newContact = new Contact(posted_data);
        var contactSave = await newContact.save();
        
        if(contactSave) {
            req.flash("success_messages", 'We have successfully received your message. Our team will contact you shortly.');
            return res.redirect("/customer/contact-support");
        }else{
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect("/customer/contact-support");
        }
    });

    router.post('/saveCustomerSupportBooking', async function(req, res, next){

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
            return res.redirect("/customer/contact-support");
        }else {
            req.flash("error_messages", 'Something went wrong, please try again.');
            return res.redirect("/customer/contact-support");
        }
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
                    localField:"activity_data.user_id",
                    foreignField:"_id",
                    as:"host_data"
                }
            },
            {
                $unwind:"$activity_data"
            },
            {
                $unwind:"$host_data"
            },
            {
                $match: { "user_id" : mongoose.Types.ObjectId(req.userinfo.user._id) }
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
                    host_name: "$host_data.name"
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

        res.render('customer/activity-calendar', {
            title: 'Punjab Trading Company Calendar',
            userinfo: req.userinfo,
            allBookings: allBookings,
            error: false
        });
    });



    router.get('/order-history/:page*?', async function(req, res, next) {
        var User = helper.getModel("user");
        var Order = helper.getModel("order");
        var Activity = helper.getModel("activity");

        var perPage = parseInt(process.env.PER_PAGE);
        var page = req.params.page || 1;
        var totalOrders = await Order.count({ user_id: req.userinfo.user._id });

        let orderList = await Order
                    .find({user_id: req.userinfo.user._id})
                    .populate({
                        path: "items.activityId",
                        select: "name image amount slug short_name",
                        populate: {
                           path: 'user_id',
                           select: "name",
                         } 
                    })
                    .sort({"created_at":-1})
                    .skip(perPage * page - perPage)
                    .limit(perPage)

        
        // var sendEmailResponse = await sendOrderEmail(Order, req.userinfo.user, "60fa5f24767c25b8e95658e1");
        // res.send(sendEmailResponse);
        // res.end();
        // return;

        var pagination_html = "";
        var pages = Math.ceil(totalOrders / perPage);
        var i = Number(page) > 5
            ? Number(page) - 4
            : 1;
        for (; i <= Number(page) + 4 && i <= pages; i++) {
            if (i == page) {
                pagination_html += '<li class="active page-item"><a class="page-link bg-primary border-primary">' + i + "</a></li>";
            } else {
                pagination_html += '<li class="page-item"><a class="page-link" href="/customer/order-history/' + i + '">' + i + "</a></li>";
            }
            if (i == Number(page) + 4 && i < pages) {
                pagination_html += '<li class="disabled page-item"><a class="page-link">...</a></li>';
            }
        }
        res.render('customer/order-history', {
            title: 'Punjab Trading Company Order History',
            userinfo: req.userinfo,
            orderList: orderList,
            current: page,
            pages: pages,
            pagination_html: pagination_html,
            error: false
        });
    });

    router.get('/get_booking_detail/:booking_id', function(req, res, next){
        var booking_id = req.params.booking_id || 0;
        var Booking = helper.getModel('booking');
        if(booking_id){
            Booking.findOne({_id: booking_id},null, function(err, booking_detail){
                if(err){
                    res.json({
                        error: true,
                        message: makeMongooseErrorMsgArray(err),
                        responseCode: 0
                    });
                    res.end();
                    return;
                }else if(!booking_detail){
                    res.json({
                        error: true,
                        message: "No booking schedule data found",
                        responseCode: 0
                    });
                    res.end();
                    return;
                }
                else{
                    return res.render('booking-detail', {
                        userinfo: req.userinfo,
                        booking_detail: booking_detail
                    });
                    res.end();
                }
            });
        }
    });

    /**
        @@ View Order
    **/
    router.get('/order-detail/:order_id/view', async function(req, res, next) {
        console.log(12) ; 
        var User = helper.getModel("user");
        var Order = helper.getModel("order");
        var Activity = helper.getModel("activity");
        var mongoose = require("mongoose");
        var order_id = req.params.order_id || false;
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
                    user_id:"$user_id",
                    order_number: "$order_number",
                    order_total: "$order_total",
                    payment_method: "$payment_method",
                    items: "$items",
                    status: "$status",
                    created_at:"$created_at",
                    user_data:"$user_data",
                    item_data: "$item_data",
                    shipping_address: 1,

                    // 🧾 BILLING ADDRESS (if exists)
                    billing_address: 1,
              
                    // 🚚 shipment info (if added earlier)
                    shipment_id: 1,
                    tracking_id: 1,
                    courier: 1,
                    shipment_status: 1,
                }
            },
            {
                $match: { "order_id" : mongoose.Types.ObjectId(order_id), "user_id": mongoose.Types.ObjectId(req.userinfo.user._id) }
            }
            
        ]).exec(function(err, result) {
            console.log("result",result)
            res.render('customer/order-detail', {
                title: 'Punjab Trading Company Order Detail',
                userinfo: req.userinfo,
                orderDetail: result[0],
                error: false
            });

        });
    });

    router.post('/cancel-order', async function(req, res, next){
        var order_id = req.body.order_id || 0;
        var Order = helper.getModel('order');
        var Booking = helper.getModel('booking');
        if(order_id){
            var conditions = { _id: order_id };
            var updated_data = await Order.findOneAndUpdate(conditions, { $set:{ status: 2 } }, { new: true } );
            // var updatedBooking = await Booking.updateMany( { order_id: order_id }, { $set: { payment_status: 2 } });
            if(!updated_data){
                res.json({
                    error: true,
                    message: "Something went wrong, please try again",
                    responseCode: 0
                });
                res.end();
                return;
            }else{
                var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'cancel-order.html'));
                html_content = (html_content + "").replace("{{NAME}}", req.userinfo.user.name).replace(/{{ORDER_ID}}/gi, updated_data.order_number)
                // Send EMAIL
                var mailOptions = {
                    from: '"The Punjab Trading Company Support" <punjabtradco1999@gmail.com>',
                    to: 'punjabtradco1999@gmail.com',
                    subject: "Punjab Trading Company | Cancellation Order "+updated_data.order_number,
                    text: "Punjab Trading Company | Cancellation Order "+updated_data.order_number,
                    html: html_content // html body
                };
                mailer.sendMail(mailOptions);
                res.json({
                    error: false,
                    message: "Success",
                    responseCode: 1,
                    updated_order: updated_data,
                    updatedBooking: updatedBooking,
                });
                res.end();
                return;
            }
        }
    });

    router.get('/message', async (req, res)=>{
        try {
            var User = helper.getModel("user");
            var Message = helper.getModel('message');
            var populateQuery = [
                {
                    path: "user_id",
                  
                }, {
                    path: "host_id",
                    
                }   
            ];
            var userInfo = await User.find({user_type: 2});
            
            var user_id = req.userinfo.user._id;
            var chatdata = await Message.find({user_id: user_id}).sort({created_at: -1}).populate(populateQuery);
            
            console.log("chat data", chatdata);

            console.log("user_id", user_id);
            res.render("customer/message", {
                title: 'Message',
                userinfo: req.userinfo,
                user_data: userInfo,
                user_id: user_id,
                chat_info: chatdata,
                error: false
            })
        } catch (err) {
            res.render('error', {
                title: 'Punjab Trading Company Messages',
                error: true
            });
        }
    })

    router.post('/message', async (req, res)=>{
        try {
            var User = helper.getModel("user");
            var Message = helper.getModel('message');
            var testmessage = req.body.testmessage;

            var user_data = {};
            var sender_id = req.userinfo.user._id;
            user_data.user_id = req.body.user;
            user_data.host_id = req.body.host;
            user_data.subject = req.body.subject;
            user_data.message = req.body.message;
            user_data.sender_id = sender_id;
            user_data.user_type = 1;
            var userinfo = new Message(user_data);
            console.log("user data befor save", userinfo);
            var savemessage = await userinfo.save();
            console.log("savemessage", savemessage);

            var hostDetail = await User.findOne({_id: user_data.host_id});
            var CustomerDetail = await User.findOne({_id: user_data.user_id});
            var messageViewURL = `${config.base_url}host/message/`;
            var messageViewLink = '<a style="padding: 5px 10px; color: #ffffff; font-weight: 400;display: inline-block;text-decoration: none;font-size: 16px;line-height: 1.25em;border-color: #0a66c2; background-color: #0a66c2; border-radius: 34px; border-width: 1px; border-style: solid;" href="'+messageViewURL+'">View Message</a>';
            var html_content = fs.readFileSync(path.join(path.dirname(require.main.filename),'views', 'email_templates', 'message.html'));
            html_content = (html_content + "").replace("{{NAME}}", hostDetail.name).replace("{{SENDER_NAME}}", CustomerDetail.name).replace("{{LINK}}", messageViewLink);
            // Send EMAIL
            var mailOptions = {
                from: '"'+CustomerDetail.name+' via Punjab Trading Company" <punjabtradco1999@gmail.com>',
                to: hostDetail.email,
                subject: CustomerDetail.firstname + " just messaged you",
                text: "New Message",
                html: html_content // html body
            };
            mailer.sendMail(mailOptions);

            if(testmessage == 1){
                return res.redirect(req.header("Referer"));
            }else{
                res.redirect('/customer/message')
            }
           
        } catch (err) {
            res.render('error', {
                title: 'Punjab Trading Company Messages',
                error: true
            });
        }
    });

    router.get("/message/:id/view", async (req, res)=>{
        try{
            var User = helper.getModel("user");
            var Message = helper.getModel('message');
            var user_id = req.userinfo.user._id;
            var hostdata = await User.findOne({_id: req.params.id});
            var userdata = await User.findOne({_id: user_id});
            
            console.log("host name ", hostdata.name);
            var messageInfo = await Message.find({user_id: user_id, host_id: req.params.id}).sort({created_at: +1});
            console.log("chat data", messageInfo);

            res.render('customer/chat',{
                title: 'Chat Message',
                userinfo: req.userinfo,
                message_data: messageInfo,
                // chatdata: chataData,
                hostname: hostdata,
                userdata:userdata,
                error: false
            })
        }catch (err) {
            res.render('error', {
                title: 'Punjab Trading Company Messages',
                error: true
            });
        }
          
    });

    router.get("/customerLoyalty", async(req, res)=>{
        try {
            var User = helper.getModel("user");
            var user_id = req.userinfo.user._id;
            var purchased = await User.findOne({_id: user_id});
            console.log("purchased data", purchased);
            purchased = purchased.toObject();
            if(!purchased.rewardPoints || typeof purchased.rewardPoints=="undefined")
                purchased.rewardPoints = 0;

            res.render('customer/customer-loyalty',{
                title: 'Customer Loyalty Program',
                userinfo: req.userinfo,
                purchasedInfo: purchased,
                error: false
            })
        } catch (err) {
            res.render('error', {
                title: 'Customer Loyalty',
                error: true
            });
        }  
    })

	module.exports = router;

	// Optionally set a different controller name...this defaults to current file path, excluding base route dir path and file extension.
	// So, for a file, /routes/foo/bar/foobar.js, where /routes/ is base route dir, controller will default to foo/bar/foobar
	// Also, if some file is named index.js, then the full name is ignored, but the path is taken into consideration for defining controller name

	//module.exports.controller = "";
})();

