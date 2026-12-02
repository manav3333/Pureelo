(function() {
    var express = require('express');
    var router = express.Router();
    var jwt = require('jsonwebtoken');
    const path = require('path');
    var nodemailer = require('nodemailer');
    var fs = require("fs");
    const gm = require("gm");
    const config = require(path.dirname(require.main.filename) + path.sep + 'config' + path.sep + 'index.json');
    
    router.get('/host-profile/:username', function(req, res, next){
        var posted_headers = req.headers;

        //call Class Schedules
        console.log('posted_headers', posted_headers);
        // check for basic auth header
        if (!req.headers['x-api-key'] || req.headers['x-api-key'] != "ACTIVINGO{[!]}@#$%^(*&^%$*)") {
            return res.status(401).json({ message: 'Unauthorised Request' });
        }
        var User = helper.getModel("user");
        var ActivitySchedule = helper.getModel("activity");
        if(!req.params.username){
            res.json({
                error: true,
                message: "username is required",
            });
            return res.end();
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
                    $project:{                        
                        name: "$name",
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
                res.json({
                    error: true,
                    message: "Something went wrong, please try again: " + err,
                });
                return res.end();                
            } else {
                if(!user){
                    res.json({
                        error: true,
                        message: "This username doesn't exist",
                    });
                    return res.end();
                }else{
        
                    var mongoose = require("mongoose");
                    var userConditions = { user_id: mongoose.Types.ObjectId(user._id) };
                    _loadUserActivities(userConditions, function(errors, userActivities) {

                        if(errors){
                            res.json({
                                error: true,
                                message: "Something went wrong, please try again: " + errors,
                            });
                            return res.end();                            
                        }else{
                            res.json({
                                error: false,
                                message: "Success",
                                userProfile: user,
                                userActivities: userActivities
                            });
                            return res.end();                            
                        }
                    })
                }
            }
        });        
    })

    module.exports = router;

    // Optionally set a different controller name...this defaults to current file path, excluding base route dir path and file extension.
    // So, for a file, /routes/foo/bar/foobar.js, where /routes/ is base route dir, controller will default to foo/bar/foobar
    // Also, if some file is named index.js, then the full name is ignored, but the path is taken into consideration for defining controller name

    module.exports.controller = "api";
})();