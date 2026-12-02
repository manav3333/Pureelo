
(function(){
	var mongoose = require('mongoose');

	var otpSchema = new mongoose.Schema({
        phone: { type: String, trim: true, required: false },
        email: { type: String, trim: true, required: false },
        code: { type: String, trim: true, required: true },
        expireIn: { type: Number, required: true },
        type: { type: String, trim: true, required: false }
	},{
        timestamps: true
    });

    otpSchema.index({ phone: 1 });
    otpSchema.index({ email: 1 });
    otpSchema.index({ expireIn: 1 });

	var OTP = mongoose.models.otp || mongoose.model('otp', otpSchema);

	module.exports = OTP;
})();