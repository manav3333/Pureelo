(function(){
	var mongoose = require('mongoose');
	const Schema = mongoose.Schema;

	let ItemSchema = new Schema({
        activityId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "activity",
        },
        hostId:{
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
        },
        quantity: {
            type: Number,
            required: true,
            min: [1, 'Quantity can not be less then 1.']
        },
        price: {
            type: Number,
            required: true
        },
        total: {
            type: Number,
            required: true,
        }
    }, {
        timestamps: true
    });

	// ✅ NEW: Address Schema (reusable)
	const AddressSchema = new Schema({
		name: String,
		phone: String,
		alterNatePhone: String,
		companyName: String,
		country: String,
		address: String,
		city: String,
		state: String,
		zip: String
	}, { _id: false });

	var orderSchema = new Schema({

		order_number: {
			type: String,
			required: true
		},

		user_id: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'user',	
			required: [true, 'user id is required']
		},

		notes: {
			type: String,
			required: false
		},

		items: [ItemSchema],

		payment: {
			type: mongoose.Schema.Types.Mixed,
			required: true
		},

		payment_method:{
			type: String,
			required: false
		},

		transactionId: {
			type: String,
			required: false
		},

		order_total: {
			type: Number,
			required: true
		},

		subTotal: {
            default: 0,
            type: Number
        },

		taxTotal: {
            default: 0,
            type: Number
        },

        discountPrice: {
            default: 0,
            type: Number
        },

		// 📍 FIXED: structured shipping address
		shipping_address: {
			type: AddressSchema,
			required: false
		},

		// 🧾 NEW: billing address
		billing_address: {
			type: AddressSchema,
			required: false
		},

		shipping_method:{
			type: String,
			required: false
		},

		shipping_total:{
			type: Number,
			required: false
		},

		// 🚚 SHIPPING FIELDS (for ShipKloud)
		shipment_id: String,
		tracking_id: String,
		courier: String,

		shipment_status: {
			type: String,
			enum: ["pending", "created", "shipped", "in_transit", "out_for_delivery", "delivered", "failed"],
			default: "pending"
		},

		total_refunded_amount:{
			default: 0,
			type: Number
		},

		how_it_works_options: {
			type: String,
			trim: true,
			required: false
		},

		isSettled:{
			type: Boolean,
            required: true,
            default:false
		},

		status:{
			type: Number,
			required: true
		},

		created_at: Date,
		updated_at: Date

	});

	// timestamps
	orderSchema.pre('save', function(next) {
	  var currentDate = new Date();
	  this.updated_at = currentDate;

	  if (!this.created_at)
	    this.created_at = currentDate;

	  next();
	});

	var Order = mongoose.model('order', orderSchema);
	module.exports = Order;

})();