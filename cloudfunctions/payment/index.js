// 云函数入口文件 - 支付 V2（支持积分充值）
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command
const ordersCollection = db.collection('orders')
const usersCollection = db.collection('users')
const pointRecordsCollection = db.collection('pointRecords')
const pointProductsCollection = db.collection('pointProducts')

// 微信支付商户号（10位数字）。在云开发控制台 -> 云函数 payment -> 环境变量中配置 SUB_MCH_ID
const SUB_MCH_ID = process.env.SUB_MCH_ID || ''

/**
 * 云函数：积分充值支付
 * 
 * 输入参数：
 * - action: 'getPointProducts' | 'createRechargeOrder' | 'payNotify' | 'getOrders'
 * - productId: 积分产品ID（createRechargeOrder时必填）
 * 
 * 输出：
 * - 成功：{ success: true, data: {...} }
 * - 失败：{ success: false, error: '错误信息' }
 */
exports.main = async (event, context) => {
  // 微信支付结果回调：微信服务器直接调用，event 中无 action，带有 return_code
  if (event.return_code) {
    return await handlePayNotify(event)
  }

  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  const { action, productId } = event

  try {
    switch (action) {
      case 'getPointProducts':
        return await getPointProducts()
      case 'createRechargeOrder':
        return await createRechargeOrder(openid, productId)
      case 'createCustomRecharge':
        return await createCustomRecharge(openid, event.points)
      case 'getOrders':
        return await getOrders(openid)
      case 'getOrderDetail':
        return await getOrderDetail(openid, event.orderId)
      default:
        return { success: false, error: '无效的操作' }
    }
  } catch (err) {
    console.error('支付云函数执行错误:', err)
    return { success: false, error: err.message || '服务器错误' }
  }
}

/**
 * 获取积分充值产品列表
 */
async function getPointProducts() {
  const result = await pointProductsCollection
    .where({ isActive: true })
    .orderBy('sort', 'asc')
    .get()

  const products = result.data.map(item => ({
    productId: item._id,
    name: item.name,
    points: item.points,
    price: item.price,
    originalPrice: item.originalPrice,
    isHot: item.isHot,
    priceYuan: (item.price / 100).toFixed(2),
    originalPriceYuan: (item.originalPrice / 100).toFixed(2)
  }))

  return { success: true, data: products }
}

/**
 * 创建积分充值订单
 */
async function createRechargeOrder(openid, productId) {
  // 查询产品
  const productResult = await pointProductsCollection.doc(productId).get()
  
  if (!productResult.data) {
    return { success: false, error: '产品不存在' }
  }

  const product = productResult.data

  // 生成订单号
  const orderNo = generateOrderNo()

  // 创建订单
  const orderData = {
    orderNo,
    openid,
    type: 'recharge',  // 充值订单
    productId,
    productName: product.name,
    points: product.points,  // 充值获得的积分
    amount: product.price,
    status: 'pending',
    createTime: db.serverDate()
  }

  const orderResult = await ordersCollection.add({ data: orderData })
  const orderId = orderResult._id

  const wxContext = cloud.getWXContext()

  try {
    // 调用微信支付
    const payResult = await cloud.cloudPay.unifiedOrder({
      body: `充值${product.points}积分`,
      outTradeNo: orderNo,
      spbillCreateIp: '127.0.0.1',
      totalFee: product.price,
      envId: wxContext.ENV,
      functionName: 'payment',
      subMchId: SUB_MCH_ID,
      nonceStr: generateNonceStr()
    })

    console.log('unifiedOrder 返回:', JSON.stringify(payResult))

    // returnCode 表示通信成功，resultCode 表示业务成功，二者都需为 SUCCESS
    if (payResult.returnCode !== 'SUCCESS' || payResult.resultCode !== 'SUCCESS') {
      await ordersCollection.doc(orderId).remove()
      return { success: false, error: payResult.errCodeDes || payResult.returnMsg || '下单失败' }
    }

    // 校验 prepay_id 非空，否则前端无法调起支付
    if (!payResult.payment || !payResult.payment.package || payResult.payment.package === 'prepay_id=') {
      await ordersCollection.doc(orderId).remove()
      return { success: false, error: '支付预下单失败，请稍后重试' }
    }

    return {
      success: true,
      data: {
        orderId,
        orderNo,
        points: product.points,
        payment: payResult.payment
      }
    }
  } catch (err) {
    console.error('统一下单失败:', err)
    await ordersCollection.doc(orderId).remove()
    return { success: false, error: '发起支付失败' }
  }
}

/**
 * 创建自定义金额充值订单
 */
async function createCustomRecharge(openid, points) {
  if (!points || points < 10) {
    return { success: false, error: '充值积分不能少于10' }
  }

  const amount = points * 10
  const orderNo = generateOrderNo()

  const orderData = {
    orderNo,
    openid,
    type: 'recharge',
    productId: '',
    productName: `自定义充值${points}积分`,
    points: points,
    amount: amount,
    status: 'pending',
    createTime: db.serverDate()
  }

  const orderResult = await ordersCollection.add({ data: orderData })
  const orderId = orderResult._id

  const wxContext = cloud.getWXContext()

  try {
    const payResult = await cloud.cloudPay.unifiedOrder({
      body: `充值${points}积分`,
      outTradeNo: orderNo,
      spbillCreateIp: '127.0.0.1',
      totalFee: amount,
      envId: wxContext.ENV,
      functionName: 'payment',
      subMchId: SUB_MCH_ID,
      nonceStr: generateNonceStr()
    })

    console.log('unifiedOrder 返回:', JSON.stringify(payResult))

    // returnCode 表示通信成功，resultCode 表示业务成功，二者都需为 SUCCESS
    if (payResult.returnCode !== 'SUCCESS' || payResult.resultCode !== 'SUCCESS') {
      await ordersCollection.doc(orderId).remove()
      return { success: false, error: payResult.errCodeDes || payResult.returnMsg || '下单失败' }
    }

    // 校验 prepay_id 非空，否则前端无法调起支付
    if (!payResult.payment || !payResult.payment.package || payResult.payment.package === 'prepay_id=') {
      await ordersCollection.doc(orderId).remove()
      return { success: false, error: '支付预下单失败，请稍后重试' }
    }

    return {
      success: true,
      data: {
        orderId,
        orderNo,
        points: points,
        payment: payResult.payment
      }
    }
  } catch (err) {
    console.error('统一下单失败:', err)
    await ordersCollection.doc(orderId).remove()
    return { success: false, error: '发起支付失败' }
  }
}

/**
 * 处理微信支付结果回调（充值到账）
 * 微信服务器异步调用，event 为微信支付回调字段（下划线命名）
 */
async function handlePayNotify(event) {
  console.log('支付回调:', event)

  const { return_code, result_code, out_trade_no, transaction_id, total_fee } = event

  // 校验支付结果，非成功状态直接返回失败
  if (return_code !== 'SUCCESS' || result_code !== 'SUCCESS') {
    console.warn('支付未成功:', return_code, result_code)
    return { errcode: -1, errmsg: '支付未成功' }
  }

  if (!out_trade_no) {
    return { errcode: -1, errmsg: '缺少订单号' }
  }

  // 查询订单
  const orderResult = await ordersCollection.where({ orderNo: out_trade_no }).get()

  if (orderResult.data.length === 0) {
    return { errcode: -1, errmsg: '订单不存在' }
  }

  const order = orderResult.data[0]

  // 已处理则跳过
  if (order.status === 'paid') {
    return { errcode: 0, errmsg: 'success' }
  }

  // 核对金额，防止篡改
  if (total_fee && Number(total_fee) !== order.amount) {
    console.error('金额不一致:', total_fee, order.amount)
    return { errcode: -1, errmsg: '金额不一致' }
  }

  // 更新订单状态
  await ordersCollection.doc(order._id).update({
    data: {
      status: 'paid',
      transactionId: transaction_id,
      paidAt: db.serverDate()
    }
  })

  // 给用户加积分
  const userResult = await usersCollection.where({ openid: order.openid }).get()
  
  if (userResult.data.length > 0) {
    const user = userResult.data[0]
    const newPoints = (user.points || 0) + order.points
    const newTotalRecharge = (user.totalRecharge || 0) + order.amount

    await usersCollection.doc(user._id).update({
      data: {
        points: newPoints,
        totalRecharge: newTotalRecharge
      }
    })

    // 记录积分流水
    await pointRecordsCollection.add({
      data: {
        openid: order.openid,
        type: 'recharge',
        points: order.points,
        balance: newPoints,
        remark: `充值${order.points}积分`,
        orderId: order._id,
        createTime: db.serverDate()
      }
    })
  }

  return { errcode: 0, errmsg: 'success' }
}

/**
 * 获取用户订单列表
 */
async function getOrders(openid) {
  const result = await ordersCollection
    .where({ openid, type: 'recharge' })
    .orderBy('createTime', 'desc')
    .limit(50)
    .get()

  const orders = result.data.map(item => ({
    orderId: item._id,
    orderNo: item.orderNo,
    productName: item.productName,
    points: item.points,
    amount: item.amount,
    amountYuan: (item.amount / 100).toFixed(2),
    status: item.status,
    createTime: item.createTime,
    paidAt: item.paidAt
  }))

  return { success: true, data: orders }
}

/**
 * 获取订单详情
 */
async function getOrderDetail(openid, orderId) {
  const result = await ordersCollection.doc(orderId).get()

  if (!result.data || result.data.openid !== openid) {
    return { success: false, error: '订单不存在或无权访问' }
  }

  const order = result.data
  return {
    success: true,
    data: {
      orderId: order._id,
      orderNo: order.orderNo,
      productName: order.productName,
      points: order.points,
      amount: order.amount,
      amountYuan: (order.amount / 100).toFixed(2),
      status: order.status,
      transactionId: order.transactionId,
      createTime: order.createTime,
      paidAt: order.paidAt
    }
  }
}

// ========== 工具函数 ==========

function generateOrderNo() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const hour = String(now.getHours()).padStart(2, '0')
  const minute = String(now.getMinutes()).padStart(2, '0')
  const second = String(now.getSeconds()).padStart(2, '0')
  const random = String(Math.floor(Math.random() * 10000)).padStart(4, '0')
  
  return `QS${year}${month}${day}${hour}${minute}${second}${random}`
}

function generateNonceStr() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < 32; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}
