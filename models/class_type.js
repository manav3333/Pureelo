(function(){
	var mongoose = require('mongoose');
	var mongoosePaginate = require('mongoose-paginate');
	var classTypeSchema = new mongoose.Schema({
		name: {
			type: String,
			require: true,
			trim: true,
		},
		slug: {
			type: String,
			require: false,
			trim: true,
		},
		description: {
			type: String,
			require: true,
			trim: true,
		},
		sort_order: {
			type: Number,
			required: false,
		},
		status: {
			type: Boolean,
			required: true,
			default: true
		}
	});

	classTypeSchema.plugin(mongoosePaginate);
	
	var ClassType = mongoose.model('class_type', classTypeSchema);

	module.exports = ClassType;
})();