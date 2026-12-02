(function(){
    const mongoose = require('mongoose');

    const messageSchema = mongoose.Schema({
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
        subject:{
            type: String,
            required:false
        },
        message:{
            type:String,
            required: true
        },
        sender_id:{
            type: String,
            required:true
        },
        user_type: {
            type: Number,
            required: true,
        },
        created_at: Date,
        updated_at: Date,

    });
    
    messageSchema.pre('save', function(next) {
    
    var currentDate = new Date();

   
    this.updated_at = currentDate;

    if (!this.created_at)
    this.created_at = currentDate;

    next();
});
    module.exports = mongoose.model("message", messageSchema);
})();
