(function(){
	var mongoose = require('mongoose');

	var activityViewSchema = new mongoose.Schema({
		activity_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'activity',
			required: true
		},
		user_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',
			required: true
		},
		host_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',
			required: true
		},
		
		status: {
			type: Boolean,
			required: true,
			default: true
		},
		created_at: Date,
		
		view_date:{
			type:Number
		},

		updated_at: Date
	});

	// on every save, add the date
	activityViewSchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});
	var ActivityView = mongoose.model('activity_view', activityViewSchema);

	module.exports = ActivityView;
	
})();