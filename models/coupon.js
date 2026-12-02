
(function(){
	var mongoose = require('mongoose');

	var couponSchema = new mongoose.Schema({
        user_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
        },
        title:{
            type: String,
            required: false
        },
        description:{
            type: String,
            required: false
        },
        discountType:{
            type: String,
            required: false
        },
        amount:{
            type: Number,
            required: true
        },
        expireDate:{
            type: Date,
            required: false
        },
        forActivity: [{required: false, type:mongoose.Schema.Types.ObjectId, ref:'activity'}],
		created_at: Date,

		updated_at: Date
	});

	// on every save, add the date
	couponSchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});

	var Coupon = mongoose.model('coupon', couponSchema);

	module.exports = Coupon;
})();