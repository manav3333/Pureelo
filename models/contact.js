(function(){
	var mongoose = require('mongoose');

	
	var contactSchema = new mongoose.Schema({
		name: {
			type: String,
			trim: true,
			required: true
		},
		email: {
			type: String,
			trim: true,
			required: true
		},
		subject: {
			type: String,
			trim: true,
			required: true
		},
		message: {
			type: String,
			trim: true,
			required: false
		},
		bookingdate: {
			type: Date,
			require: false
			
		},
		bookingtime:{
			type: String,
			trim: true,
			require: false
		},
		type:{
			type: Number,
			required: true,
		},
		phone:{
			type: String,
			required: false
		},
		status: {
			type: Number,
			default: 0,
			required: true,
		},
		created_at: Date,

		updated_at: Date
	});

	// on every save, add the date
	contactSchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});

	var Contact = mongoose.model('contact', contactSchema);

	module.exports = Contact;
})();