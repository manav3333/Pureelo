(function(){
    const mongoose = require('mongoose');
    const Schema = mongoose.Schema;
   
    const WishListSchema = new Schema({
        user_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "user",
        },
        activity_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "activity",
        },
    }, {
        timestamps: true
    })
    module.exports = mongoose.model('wishlist', WishListSchema);
})();