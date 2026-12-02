(function(){
    const mongoose = require('mongoose');

    const emailTemSchema = mongoose.Schema({
        name: {
            type: String,
            required: false
        },
        emailTemplate:{
            type: String,
            required: false
        },
        subject: {
            type: String,
            required: false
        },
        status: {
            type: Number,
            default: 1,
            required:true
        }
    });

    module.exports = mongoose.model("email_template", emailTemSchema);
})();