(function(){
	var mongoose = require('mongoose');
	var mongoosePaginate = require('mongoose-paginate');
	var subCategoryTypeSchema = new mongoose.Schema({
		name: {
			type: String,
			require: true,
			trim: true,
		},
		description: {
			type: String,
			require: true,
			trim: true,
		},
		class_type: {
			type: mongoose.Schema.Types.ObjectId,
			ref: 'class_type',
			required: true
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

	subCategoryTypeSchema.plugin(mongoosePaginate);
	
	var SubCategory = mongoose.model('sub_category', subCategoryTypeSchema);

	module.exports = SubCategory;
})();