(function(){
	var mongoose = require('mongoose');
	const Schema = mongoose.Schema;

	var trackingHistorySchema = new Schema({

		order_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'order',
			required: true
		},

		order_number: {
			type: String,
			required: false
		},

		tracking_id: {
			type: String,
			required: false
		},

		courier: {
			type: String,
			required: false
		},

		status: {
			type: String, // e.g. "In Transit", "Delivered"
			required: false
		},

		description: {
			type: String,
			required: false
		},

		location: {
			type: String,
			required: false
		},

		event_time: {
			type: Date,
			required: false
		},

		raw_data: {
			type: mongoose.Schema.Types.Mixed,
			required: false
		},

		created_at: Date,
		updated_at: Date

	});

	// auto timestamps (same style as your Order model)
	trackingHistorySchema.pre('save', function(next) {
		var currentDate = new Date();

		this.updated_at = currentDate;

		if (!this.created_at)
			this.created_at = currentDate;

		next();
	});

	var TrackingHistory = mongoose.model('tracking_history', trackingHistorySchema);

	module.exports = TrackingHistory;

})();