(function(){
    const mongoose = require('mongoose');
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
        howItWorks:{
            type: String,
            required: true,
            default: "add_to_cart"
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
        },
        checkoutUrl:{
            default: '',
            type: String,
        },
        booking_date:{
            type: Date,
            trim: true,
            required: false
        },
        timeSlot:{
            type: String,
            trim: true,
            required: false
        },
        timezone:{
            type:String,
            required:false
        },
        bookingExpired:{
            type: Boolean,
            required: true,
            default: false
        },
    }, {
        timestamps: true
    })
    const CartSchema = new Schema({
        items: [ItemSchema],
        user_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
        },
        subTotal: {
            default: 0,
            type: Number
        },
        merchantTransactionId:{
			required: false
		},
    }, {
        timestamps: true
    })
    module.exports = mongoose.model('cart', CartSchema);
})();