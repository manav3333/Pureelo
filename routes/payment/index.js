const { post } = require('request');
const axios = require("axios");

(function (){
    var express = require('express');
    var router = express.Router();
    var jwt = require('jsonwebtoken');
    const path = require('path');
    const Razorpay = require("razorpay");
    const crypto = require("crypto");
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const normalizePhone = (phone = "") => {
      const digits = String(phone).replace(/\D/g, "");
      if (digits.length === 13 && digits.startsWith("91")) {
        return digits.slice(2);
      }
      if (digits.length === 12 && digits.startsWith("91")) {
        return digits.slice(2);
      }
      if (digits.length === 11 && digits.startsWith("0")) {
        return digits.slice(1);
      }
      return digits;
    };

    const isValidIndianPhone = (phone) => {
      const normalized = normalizePhone(phone);
      return /^[0-9]{10}$/.test(normalized);
    };

  router.post("/create-order", async (req, res) => {
    try {
      console.log("🔥 Payload:", req.body);
  
      const Order = helper.getModel("order");
      const Activity = helper.getModel("activity");
      const Cart = helper.getModel("cart");
  
      // ✅ Extract from payload
      const {
        activityId,
        hostId,
        quantity,
        discountPrice,
        shippingAmount,
        phone,
        altphone,
        shippingName,
        companyName,
        country,
        address,
        city,
        state,
        zip
      } = req.body;

      // ❌ VALIDATE INPUTS
      if (!activityId || !hostId || !quantity) {
        return res.status(400).json({ success: false, message: "Missing required fields" });
      }

      if (!isValidIndianPhone(phone)) {
        return res.status(400).json({
          success: false,
          message: "Invalid phone. Please provide a 10-digit Indian mobile number."
        });
      }

      const finalQty = parseInt(quantity);
      if (finalQty <= 0 || isNaN(finalQty)) {
        return res.status(400).json({ success: false, message: "Invalid quantity" });
      }

      // 🔐 FETCH ACTIVITY FROM DB (DON'T TRUST FRONTEND AMOUNT)
      const activity = await Activity.findById(activityId);
      if (!activity) {
        return res.status(400).json({ success: false, message: "Activity not found" });
      }

      // ✅ FETCH CART (ALL ITEMS)
      const cart = await Cart.findOne({user_id: req.userinfo?.user?._id});
      if (!cart || !cart.items || cart.items.length === 0) {
        return res.status(400).json({ success: false, message: "Cart is empty" });
      }

      // ✅ SERVER-SIDE CALCULATION (SECURE)
      // Calculate based on cart total, not individual item
      const basePrice = parseFloat(cart.subTotal || 0);
      const finalShipping = parseFloat(shippingAmount || 0);
      let finalDiscount = 0;

      // Validate discount if provided
      if (discountPrice && parseFloat(discountPrice) > 0) {
        finalDiscount = Math.round(parseFloat(discountPrice));
        if (finalDiscount > basePrice) {
          finalDiscount = basePrice; // Prevent discount exceeding base price
        }
      }

      // Tax calculation
      const finalTax = 0;
      
      // FINAL CALCULATION
      const finalSubTotal = basePrice;
      const finalTotal = basePrice + finalShipping + finalTax - finalDiscount;

      console.log("✅ Server Calculation:", {
        basePrice,
        finalShipping,
        finalDiscount,
        finalTax,
        finalTotal,
        cartItemsCount: cart.items.length
      });

      // 🔢 Generate Order Number
      const orderNumber = "ORD-" + Date.now();
  
      // 🧾 Create Razorpay Order (AMOUNT IN PAISE)
      const razorpayOrder = await razorpay.orders.create({
        amount: Math.round(finalTotal * 100), // Convert to paise
        currency: "INR",
        receipt: orderNumber
      });
  
      // 📦 USE ALL ITEMS FROM CART
      const items = cart.items;
  
      // 📍 Shipping Address
      const normalizedPhone = normalizePhone(phone);
      const normalizedAltPhone = normalizePhone(altphone);

      const shipping_address = {
        name: shippingName || "",
        phone: normalizedPhone,
        alterNatePhone: normalizedAltPhone,
        companyName: companyName || "",
        country: country || "",
        address: address || "",
        city: city || "",
        state: state || "",
        zip: zip || ""
      };
  
      // 💾 SAVE ORDER WITH STATUS = PENDING
      const newOrder = await Order.create({
        order_number: orderNumber,
        user_id: req.userinfo?.user?._id || null,
        items: items,
        payment: razorpayOrder,
        payment_method: "Razorpay",
        order_total: finalTotal,
        subTotal: finalSubTotal,
        taxTotal: finalTax,
        discountPrice: finalDiscount,
        shipping_total: finalShipping,
        shipping_address: shipping_address,
        status: 0, // PENDING - not paid yet
        how_it_works_options: "add_to_cart"
      });
  
      // ✅ RESPONSE TO FRONTEND
      res.json({
        success: true,
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount, // Amount in paise
        key: process.env.RAZORPAY_KEY_ID,
        orderDbId: newOrder._id // Store for verification
      });
  
    } catch (err) {
      console.error("❌ Error:", err);
      res.status(500).json({ success: false });
    }
  });
    // =====================================
  // ✅ SEND ORDER CONFIRMATION EMAIL
  // =====================================
  var sendOrderEmail = async function(Order, userInfo, orderId) {
    try {
      const Activity = helper.getModel("activity");
      let orderInfo = await Order
        .findOne({_id: orderId})
        .populate({
          path: "items.activityId",
          select: "name short_name image amount slug downloadableURL downloadableFile",
          populate: {
            path: 'user_id',
            select: "name",
          }
        });
      
      if (!orderInfo) {
        console.warn("⚠️  Order not found for email sending");
        return false;
      }
      
      const EmailTemplate = helper.getModel("email-template");
      const emailResponse = await EmailTemplate.findOne({"name": "order-confirmation"});
      
      if (!emailResponse) {
        console.warn("⚠️  Email template not found");
        return false;
      }
      
      let html_content = emailResponse.emailTemplate;
      let itemHTML = ``;
      
      if (orderInfo.items && orderInfo.items.length) {
        orderInfo.items.forEach(function(item, ind) {
          const imageURL = item.activityId?.image 
            ? process.env.BASE_URL + 'uploads/activity/' + item.activityId.image
            : process.env.BASE_URL + 'images/no-image.png';
          
          itemHTML += `<tr style="font-size: 13px;border-bottom: 1px solid #ddd;">
            <td style="padding: 12px; text-align: center;">
              <img src="${imageURL}" width="100" style="width:100px;" alt="Product">
            </td>
            <td style="padding: 12px;width:300px;">${item.activityId?.short_name || 'Product'}</td>
            <td style="padding: 12px; text-align: center;">${item.quantity}</td>
            <td style="padding: 12px; text-align: center;">₹${item.price}</td>
            <td style="padding: 12px; text-align: center;">₹${item.total}</td>
          </tr>`;
        });
      }
      
      html_content = (html_content + "")
        .replace("{{ITEMS}}", itemHTML)
        .replace(/{{ORDER_ID}}/gi, orderInfo.order_number)
        .replace("{{PAYMENT_TYPE}}", orderInfo.payment_method)
        .replace("{{NAME}}", userInfo.name)
        .replace("{{TOTAL_AMOUNT}}", orderInfo.subTotal)
        .replace("{{ORDER_TOTAL}}", orderInfo.order_total)
        .replace("{{TAX_TOTAL}}", orderInfo.taxTotal)
        .replace("{{DISCOUNT}}", orderInfo.discountPrice)
        .replace("{{SHIPPING_TOTAL}}", orderInfo.shipping_total);
      
      const mailer = require('../../config/mailer.js');
      const mailOptions = {
        from: '"Punjab Trading Company" <' + process.env.SMTP_USER + '>',
        to: userInfo.email,
        subject: "Order Confirmation - Order #" + orderInfo.order_number,
        text: 'Order Confirmation',
        html: html_content
      };
      
      mailer.sendMail(mailOptions);
      console.log("✅ Order confirmation email sent to:", userInfo.email);
      return true;
    } catch (error) {
      console.error("⚠️  Error sending order email:", error.message);
      return false;
    }
  };  
  // =====================================
  // ✅ VERIFY PAYMENT + UPDATE ORDER
  // =====================================
  router.post("/verify-payment", async (req, res) => {
    try {
      const Order = helper.getModel('order');
      const Cart = helper.getModel('cart');
      
      const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
      } = req.body;
  
      // ❌ VALIDATE INPUTS
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ success: false, message: "Missing payment details" });
      }

      // 🔐 VERIFY SIGNATURE (SECURITY CHECK)
      const generated_signature = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(razorpay_order_id + "|" + razorpay_payment_id)
        .digest("hex");
  
      if (generated_signature !== razorpay_signature) {
        console.error("❌ Signature Mismatch");
        return res.status(400).json({ success: false, message: "Payment verification failed" });
      }

      // ✅ Signature verified - Find order
      const order = await Order.findOne({ "payment.id": razorpay_order_id });

      if (!order) {
        console.error("❌ Order not found for payment ID:", razorpay_order_id);
        return res.status(400).json({ success: false, message: "Order not found" });
      }

      // ❌ PREVENT DOUBLE PAYMENT
      if (order.status === 1) {
        console.warn("⚠️  Order already paid:", razorpay_order_id);
        return res.status(400).json({ success: false, message: "Order already paid" });
      }

      // ✅ UPDATE ORDER - Mark as PAID
      const updatedOrder = await Order.findOneAndUpdate(
        { "payment.id": razorpay_order_id },
        {
          transactionId: razorpay_payment_id,
          status: 1, // 1 = PAID/COMPLETED
          isSettled: true,
          updatedAt: new Date()
        },
        { new: true }
      );

      console.log("✅ Order Updated:", updatedOrder._id);

      // ✅ SEND ORDER CONFIRMATION EMAIL TO CUSTOMER
      if (order.user_id) {
        try {
          const User = helper.getModel("user");
          const userInfo = await User.findById(order.user_id).select('name email');
          
          if (userInfo) {
            await sendOrderEmail(Order, userInfo, updatedOrder._id);
            console.log("✅ Order confirmation email triggered for:", userInfo.email);
          } else {
            console.warn("⚠️  User not found for email notification");
          }
        } catch (emailError) {
          console.error("⚠️  Error sending order email:", emailError.message);
          // Don't fail payment if email fails
        }
      }

      // ✅ CLEAR CART
      if (order.user_id) {
        await Cart.findOneAndUpdate(
          { user_id: order.user_id },
          { items: [] }
        );
        console.log("✅ Cart cleared for user:", order.user_id);
      }

      // ✅ PREPARE SHIPMENT DATA
      if (!order.shipping_address || !order.shipping_address.phone) {
        throw new Error("Missing shipping address or phone");
      }

      const data = JSON.stringify({
        order_id: order.order_number,
        order_date: new Date(order.created_at).toISOString().split("T")[0],
        order_type: "ESSENTIALS",
        consignee_name: order.shipping_address?.name || "",
        consignee_phone: order.shipping_address?.phone || "",
        consignee_alternate_phone: order.shipping_address?.alterNatePhone || "",
        consignee_email: order.payment?.email || "",
        consignee_address_line_one: order.shipping_address?.address || "",
        consignee_address_line_two: order.shipping_address?.companyName || "",
        consignee_pin_code: order.shipping_address?.zip || "",
        consignee_city: order.shipping_address?.city || "",
        consignee_state: order.shipping_address?.state || "",
        product_detail: order.items.map(item => ({
          name: item.activityId?.name || "Product",
          sku_number: item.activityId?._id?.toString() || "",
          quantity: item.quantity,
          discount: "",
          hsn: item.activityId?.HSN_CODE || "",
          unit_price: item.price,
          product_category: "Other"
        })),
        payment_type: "PREPAID",
        cod_amount: "",
        shipping_charges: order.shipping_total || 0,
        weight: 200,
        length: 10,
        width: 20,
        height: 15,
        warehouse_id: process.env.SHIPKLOUD_WAREHOUSE_ID,
        gst_ewaybill_number: "",
        gstin_number: ""
      });
      
      let config = {
        method: 'post',
        maxBodyLength: Infinity,
        url: 'https://shipkloud.com/app/api/v1/push-order',
        headers: { 
          'private-key': process.env.SHIPKLOUD_PRIVATE_KEY,
          'public-key': process.env.SHIPKLOUD_PUBLIC_KEY,
          'Content-Type': 'application/json'
        },
        data: data
      };
      
      try {
        const orderResponse = await axios.request(config);
        console.log("orderResponse",orderResponse.data);
       let  autoAssignData=JSON.stringify({
        order_id: orderResponse.data.data.order_id});
        let configAutoassign = {
          method: 'post',
          maxBodyLength: Infinity,
          url: 'https://shipkloud.com/app/api/v1/auto-assign-order',
          headers: { 
            'private-key': process.env.SHIPKLOUD_PRIVATE_KEY,
            'public-key': process.env.SHIPKLOUD_PUBLIC_KEY,
            'Content-Type': 'application/json'
          },
          data: autoAssignData
        }; 
        try {
        const autoAssignDataResponse = await axios.request(configAutoassign);
        console.log("autoAssignDataResponse",autoAssignDataResponse.data);
        await Order.findByIdAndUpdate(order._id, {
          tracking_id: autoAssignDataResponse.data.data.awb_number,
          courier:autoAssignDataResponse.data.data.courier_company
        });
        console.log("✅ Auto Assigned:", autoAssignDataResponse.data);
        }catch (autoAssignError) {
          console.error("⚠️  AutoAssign  Error:", autoAssignError.message);
        }
      } catch (shipErr) {
        console.error("⚠️  Shipping Error:", shipErr.message);
        
        // Update order with failed shipment status but don't fail payment
        await Order.findByIdAndUpdate(order._id, {
          shipment_status: "failed"
        });
      }

      // ✅ PAYMENT VERIFIED - SUCCESS
      res.json({ success: true, message: "Payment verified successfully" });
  
    } catch (err) {
      console.error("❌ Error in verify-payment:", err);
      res.status(500).json({ success: false, message: "Payment verification error" });
    }
  });
  
  /* =========================
     SHIPKLOUD WEBHOOK → TRACKING HISTORY
  ========================= */
//   router.post("/api/shipkloud/webhook", async (req, res) => {
//     try {
//       const payload = req.body;
//       const Order =  helper.getModel('order');
//       console.log("📦 Webhook:", payload);
  
//       const {
//         order_id,
//         tracking_number,
//         courier_name,
//         status,
//         event,
//         location,
//         event_time
//       } = payload;
  
//       const order = await Order.findOne({
//         order_number: order_id
//       });
  
//       if (!order) {
//         return res.status(404).json({ success: false });
//       }
//       const TrackingHistory =  helper.getModel('trackingHistory');
//       // Save tracking history
//       await TrackingHistory.create({
//         order_id: order._id,
//         order_number: order.order_number,
//         tracking_id: tracking_number,
//         courier: courier_name,
//         status: status || event,
//         description: event,
//         location: location || "",
//         event_time: event_time ? new Date(event_time) : new Date(),
//         raw_data: payload
//       });
  
//       res.json({ success: true });
  
//     } catch (err) {
//       console.error(err);
//       res.status(500).json({ success: false });
//     }
//   });
  
  /* =========================
     GET TRACKING HISTORY
  ========================= */
  router.get("/tracking/:orderId", async (req, res) => {
    try {
        const TrackingHistory =  helper.getModel('trackingHistory');
      const data = await TrackingHistory.find({
        order_id: req.params.orderId
      }).sort({ event_time: 1 });
  
      res.json({
        success: true,
        data
      });
  
    } catch (err) {
      res.status(500).json({ success: false });
    }
  });
  
  
  // =====================================
  // ✅ SUCCESS PAGE
  // =====================================
  router.get("/order-success", (req, res) => {
    res.render('order-placed',{
        title: 'Order Placed',
        userinfo: req.userinfo,
        error: false
    })
  });
  module.exports = router;
    // Optionally set a different controller name...this defaults to current file path, excluding base route dir path and file extension.
    // So, for a file, /routes/foo/bar/foobar.js, where /routes/ is base route dir, controller will default to foo/bar/foobar
    // Also, if some file is named index.js, then the full name is ignored, but the path is taken into consideration for defining controller name

    //module.exports.controller = "";
})();

