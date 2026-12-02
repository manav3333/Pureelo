(function(){
	var mongoose = require('mongoose');
	let reviewSchema = new mongoose.Schema({
        user_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
        },
        rating: {
            type: Number,
            required: true,
            min: [1, 'rating can not be less then 1.']
        },
        message: {
            type: String,
            required: false
        },
    }, {
        timestamps: true
    });

	var activitySchema = new mongoose.Schema({
		user_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',
			required: true
		},
		name: {
			type: String,
			trim: true,
			required: true
		},
		slug: {
			type: String,
			trim: true,
			required: true
		},
		short_name: {
			type: String,
			trim: true,
			required: true
		},
		
		activity_category: [{required: true, type:mongoose.Schema.Types.ObjectId, ref:'class_type'}],
		activity_subcategory: [{required: true, type:mongoose.Schema.Types.ObjectId, ref:'sub_category'}],

		start_date: {
			type: Number,
			required: false
		},
		end_date: {
			type: Number,
			required: false
		},
		quantity:{
			type: Number,
			default: 0,
			required: true
		},
		HSN_CODE:{
			type: Number,
			required: false
		},
		duration:{
			type: Number,
			trim: true,
			required: false
		},
		duration_type:{
			type: String,
			trim: true,
			required: false
		},
		schedule_length: {
			type: String,
			required: false
		},
		schedule_length_mins: {
			type: Number,
			default: 0
		},
		start_time:{
			type: String,
			trim: true,
			required: false
		},
		end_time:{
			type: String,
			trim: true,
			required: false
		},
		amount: {
			type: Number,
			required: false
		},
		image: {
			type: String,
			trim: true,
			required: false
		},
		images:[{
		    type: String
		}],
		video: {
			type: String,
			trim: true,
			required: false
		},
		activity_type: {
			type: String,
			required: false
		},
		activity_nature: {
			type: String,
			required: false
		},
		splitPayCycle: {
			type: String,
			required: false
		},
		splitPayFrequency: {
			type: Number,
			required: false
		},
		acceptProRate:{
			type: Boolean,
			required: true,
			default: false
		},
		format: {
			type: String,
			required: false
		},
		ageGroupType: {
			type: String,
			required: false
		},
		ageGroup: {
			type: String,
			required: false
		},
		ageFrom: {
			type: Number,
			required: false
		},
		ageTo: {
			type: Number,
			required: false
		},
		description: {
			type: String,
			trim: true,
			required: false
		},
		schedule: {
			type: String,
			trim: true,
			required: false
		},
		requirements: {
			type: String,
			trim: true,
			required: false
		},
		refund_policy: {
			type: String,
			trim: true,
			required: false
		},
		how_it_works: {
			type: String,
			trim: true,
			required: false
		},
		how_it_works_options: {
			type: String,
			trim: true,
			required: false
		},
		timezone:{
			type:String,
			required:false
		},
		address:{
			type: String,
			trim: true,
			required: false
		},
		city:{
			type: String,
			trim: true,
			required: false
		},
		state:{
			type: String,
			trim: true,
			required: false
		},
		zip:{
			type: String,
			trim: true,
			required: false
		},
		geoLocation: {
	        type: { type: String, default: "Point" },
	        coordinates: { type: [Number], default: [0,0] },
	        required: false
	    },
		downloadableURL:{
			type: String,
			trim: true,
			required: false
		},
		downloadableFile:{
			type: String,
			trim: true,
			required: false
		},
		isShipping:{
			type: Boolean,
			required: true,
			default: false
		},
		isPickedUp:{
			type: Boolean,
			required: true,
			default: false
		},
		shipping_amount:{
			type: Number,
			required: false
		},
		handling_amount:{
			type: Number,
			required: false
		},
		weekday:[{
		    type: String
		}],
		useDaylightTime: {
			type: Boolean,
			required: true,
			default: false
		},
		recurring: {
			type: Boolean,
			required: true,
			default: false
		},
		recurrence:{
			type: String,
			trim: true,
			required: false
		},
		recurringFrequency:{
			type: Number,
			required: false
		},
		subscription_price:{
			type: String,
			trim: true,
			required: false
		},
		subscription_period:{
			type: String,
			trim: true,
			required: false
		},
		subscription_period_interval:{
			type: Number,
			trim: true,
			required: false
		},
		is_featured: {
			type: Boolean,
			required: false
		},
		isHoliday:{
			type: Boolean,
			required: true,
			default: false
		},
		holidayName:{
			type: Array,
			required: false
		},
		isOccasion:{
			type: Boolean,
			required: true,
			default: false
		},
		occasionName:{
			type: Array,
			required: false
		},
		reviews: [reviewSchema],

		created_at: Date,

		updated_at: Date
	});
	
	activitySchema.index( { geoLocation: "2dsphere" } );
	// on every save, add the date
	activitySchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});

	activitySchema.pre('update',function(next){
		var currentDate = new Date();
		this.getUpdate().$set.updated_at = currentDate;
		next();	
	});

	var Activity = mongoose.model('activity', activitySchema);

	module.exports = Activity;
})();