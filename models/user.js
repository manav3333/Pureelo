(function(){
	var mongoose = require('mongoose');

	var userSchema = new mongoose.Schema({
		name: {
			type: String,
			trim: true,
			required: true
		},
		firstname: {
			type: String,
			trim: true,
			required: false
		},
		lastname: {
			type: String,
			trim: true,
			required: false
		},
		username:{
			type:String,
			trim:true,
			required: true,
			unique: true
		},
		uCategory: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'class_type',
			required: false
		},
		uSubCategory: [{required: false, type:mongoose.Schema.Types.ObjectId, ref:'sub_category'}],
		organizationName:{
			type:String,
			trim:true
		},
		short_description:{
			type:String,
			trim:true
		},
		phone: {
			type: String,
			trim: true,
			required: false
		},
		country_code: {
			type: String,
			trim: true,
			required: false
		},
		email: {
			type: String,
			trim: true,
			required: true
		},
		skype_name: {
			type: String,
			trim: true,
			required: false
		},
		facebook_link: {
			type: String,
			trim: true,
			required: false
		},
		youtube_link:{
			type: String,
			trim: true,
			required: false
		},
		twitter_link: {
			type: String,
			trim: true,
			required: false
		},
		insta_link: {
			type: String,
			trim: true,
			required: false
		},
		linkedin_link: {
			type: String,
			trim: true,
			required: false
		},
		bio: {
			type: String,
			trim: true,
			required: false
		},
		password: {
			type: String,
			trim: true,
			required: true
		},
		birthdate: {
			type: String,
			trim: true,
			required: false
		},
		image: {
			type: String,
			trim: true,
			required: false
		},
		vendor_thumbnail:{
			type: String,
			trim: true,
			required: false
		},
		video: {
			type: String,
			trim: true,
			required: false
		},
		video_thumbnail: {
			type: String,
			trim: true,
			required: false
		},
		video_mime: {
			type: String,
			trim: true,
			required: false
		},
		local_video: {
			type: Boolean,
			default: true,
		},
		uncompressed: {
			type: Boolean,
			default: true,
		},
		website: {
			type: String,
			trim: true,
			required: false
		},
		last_seen: {
			type: String,
			trim: true,
			required: false
		},
		is_featured: {
			type: Boolean,
			default: false,
		},
		user_type:{
			type: Number,
			required: true,
		},
		billingName: {
			type: String,
			trim: true,
			required: false
		},
		billingCompanyName: {
			type: String,
			trim: true,
			required: false
		},
		billingAddress1: {
			type: String,
			trim: true,
			required: false
		},
		billingAddress2: {
			type: String,
			trim: true,
			required: false
		},
		billingCity: {
			type: String,
			trim: true,
			required: false
		},
		billingState: {
			type: String,
			trim: true,
			required: false
		},
		billingZip: {
			type: String,
			trim: true,
			required: false
		},
		billingCountry: {
			type: String,
			trim: true,
			required: false
		},
		shippingName: {
			type: String,
			trim: true,
			required: false
		},
		shippingCompanyName: {
			type: String,
			trim: true,
			required: false
		},
		shippingAddress1: {
			type: String,
			trim: true,
			required: false
		},
		shippingAddress2: {
			type: String,
			trim: true,
			required: false
		},
		shippingCity: {
			type: String,
			trim: true,
			required: false
		},
		shippingState: {
			type: String,
			trim: true,
			required: false
		},
		shippingZip: {
			type: String,
			trim: true,
			required: false
		},
		shippingCountry: {
			type: String,
			trim: true,
			required: false
		},
		address: {
			type: String,
			trim: true,
			required: false
		},
		country: {
			type: String,
			trim: true,
			required: false
		},
		city: {
			type: String,
			trim: true,
			required: false
		},
		state: {
			type: String,
			trim: true,
			required: false
		},
		zip: {
			type: String,
			trim: true,
			required: false
		},
		uInterests: [{required: false, type:mongoose.Schema.Types.ObjectId, ref:'class_type'}],
		feeToCustomer:{
			type: Number,
			required: false,
		},
		newsletterSubscribed:{
			type: Boolean,
			required: true,
			default: false
		},
		phone_verified: {
			type: Boolean,
			required: true,
			default: false
		},
		subscriptionId:{
			type: String,
			trim: true,
			required: false
		},
		subscriptionPlanId:{
			type: String,
			trim: true,
			required: false
		},
		subscriptionPlanName:{
			type: String,
			trim: true,
			required: false
		},
		subscriptionPlanPrice:{
			type: String,
			trim: true,
			required: false
		},
		subscriptionPlanStartDate:{
			type: Date,
			required: false,
		},
		subscriptionPlanEndDate:{
			type: Date,
			required: false,
		},
		subscriptionPlanStatus:{
			type: Number,
			required: false,
		},
		subscription:{
			type: mongoose.Schema.Types.Mixed,
			required: false,
		},
		latitude:{
			type: Number,
			required: false,
		},
		longitude:{
			type: Number,
			required: false,
		},
		approved: {
			type: Boolean,
			required: true,
			default: false
		},
		status: {
			type: Boolean,
			required: true,
			default: true
		},
		last_login: {
			type: Date,
			required: false,
		},
		hasSameBillingAddress: {
			type:Boolean,
			required: false,
		},
		userFromOldWebsite:{
			type:Boolean,
			required: false,
		},
		rewardPoints:{
			type: Number,
			default: 0,
		},
		merchantTransactionId:{
			required: false
		},
		created_at: Date,

		updated_at: Date
	});

	// on every save, add the date
	userSchema.pre('save', function(next) {
		// get the current date
		var currentDate = new Date();

		// change the updated_at field to current date
		this.updated_at = currentDate;

		// if created_at doesn't exist, add to that field
		if (!this.created_at)
		this.created_at = currentDate;

		next();
	});

	var User = mongoose.model('user', userSchema);

	module.exports = User;
})();