(function(){
	var mongoose = require('mongoose');

	var bookingSchema = new mongoose.Schema({
		user_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',
			required: true
		},
		activity_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'activity',
			required: true
		},
		host_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',
			required: true
		},
		order_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'order',
			required: false
		},
		activity_name:{
			type: String,
			trim: true,
			required: false
		},
		booking_id: {
			type: String,
			trim: true,
			required: true
		},
		booking_price: {
			type: Number,
			trim: true,
			required: true
		},
		quantity:{
			type: Number,
			trim: true,
			required: true
		},
		total_amount:{
			type: Number,
			trim: true,
			required: true
		},
		payment_mode: {
			type: String,
			required: false
		},
		timeSlots: [{
			type: String,
		}],

		timeSlot:{
			type: String,
			trim: true,
			required: false
		},
		activity_type:{
			type: String,
			trim: true,
			required: false
		},
		booking_date:{
			type: Date,
			trim: true,
			required: false
		},
		timezone:{
			type:String,
			required:false
		},
		payment_status: {
			type: Number,
			trim: true,
			required: true
		},
		created_at: Date,

		updated_at: Date
	});

	// on every save, add the date
	bookingSchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});

	bookingSchema.pre('update',function(next){
		var currentDate = new Date();
		this.getUpdate().$set.updated_at = currentDate;
		next();	
	});

	var Booking = mongoose.model('booking', bookingSchema);

	module.exports = Booking;
})();