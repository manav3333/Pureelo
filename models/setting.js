(function(){
    const mongoose = require('mongoose');

    const settingShema = mongoose.Schema({
        hostAgreement: String,
        howItWorks: String,
        howItWorksForOnline: String,
        howItWorksForInPerson: String,
        howItWorksForDownloadable: String,
        howItWorksForSubscription: String,
        footermission: String,
        companyAddress:String,
        companyCity:String,
        companystate:String,
        companyZip:String,
        companyEmail:String,
        WhatIsActivingo:String,
        activingoForVideo: String,
        OurStory: String,
        aboutUsVideo: String,
        OurMission: String,
        help: String,
        youCare: String,
        memberName: String,
        jobTitle: String,
        description: String,
        image: String,
    });

    module.exports = mongoose.model("setting", settingShema);
})();