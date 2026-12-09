// 云函数入口文件 - 用户管理 V2（支持积分系统）
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const usersCollection = db.collection('users')
const pointRecordsCollection = db.collection('pointRecords')

/**
 * 云函数：用户管理 V2
 * 
 * 输入参数：
 * - action: 'login' | 'updateProfile' | 'getUserInfo' | 'bindPhone' | 'getPoints' | 'getPointRecords'
 * 
 * 输出：
 * - 成功：{ success: true, data: {...} }
 * - 失败：{ success: false, error: '错误信息' }
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  const { action, userInfo, page = 1, pageSize = 20 } = event

  try {
    switch (action) {
      case 'login':
        return await login(openid, userInfo)
      case 'updateProfile':
        return await updateProfile(openid, userInfo)
      case 'getUserInfo':
        return await getUserInfo(openid)
      case 'bindPhone':
        return await bindPhone(openid, event.cloudID, event.code)
      case 'applyInviteCode':
        return await applyInviteCode(openid, event.inviteCode)
      case 'getPoints':
        return await getPoints(openid)
      case 'getPointRecords':
        return await getPointRecords(openid, page, pageSize)
      default:
        return { success: false, error: '无效的操作' }
    }
  } catch (err) {
    console.error('用户管理云函数执行错误:', err)
    return { success: false, error: err.message || '服务器错误' }
  }
}

/**
 * 用户登录/注册 - V3版本（200积分+邀请码）
 */
async function login(openid, userInfo) {
  const userResult = await usersCollection.where({ openid }).get()
  const now = db.serverDate()

  if (userResult.data.length === 0) {
    const inviteCode = await generateUniqueInviteCode()

    const newUserData = {
      openid,
      nickName: userInfo?.nickName || '微信用户',
      avatarUrl: userInfo?.avatarUrl || '',
      phone: '',
      university: '',
      major: '',
      grade: '',
      role: 'user',
      points: 200,
      totalRecharge: 0,
      inviteCode,
      invitedByCode: '',
      createTime: now,
      updateTime: now,
      lastLoginTime: now
    }

    const result = await usersCollection.add({ data: newUserData })

    await pointRecordsCollection.add({
      data: {
        openid,
        type: 'register',
        points: 200,
        balance: 200,
        remark: '新用户注册赠送',
        createTime: now
      }
    })

    return {
      success: true,
      data: {
        userId: result._id,
        isNewUser: true,
        isFirstLogin: true,
        ...newUserData
      }
    }
  } else {
    const user = userResult.data[0]
    let inviteCode = user.inviteCode

    if (!inviteCode) {
      inviteCode = await generateUniqueInviteCode()
    }

    await usersCollection.doc(user._id).update({
      data: {
        lastLoginTime: now,
        ...(inviteCode && !user.inviteCode && { inviteCode }),
        ...(userInfo?.nickName && { nickName: userInfo.nickName }),
        ...(userInfo?.avatarUrl && { avatarUrl: userInfo.avatarUrl })
      }
    })

    return {
      success: true,
      data: {
        userId: user._id,
        isNewUser: false,
        nickName: userInfo?.nickName || user.nickName,
        avatarUrl: userInfo?.avatarUrl || user.avatarUrl,
        phone: user.phone,
        university: user.university,
        major: user.major,
        grade: user.grade,
        role: user.role || 'user',
        points: user.points || 0,
        totalRecharge: user.totalRecharge || 0,
        inviteCode: inviteCode || '',
        invitedByCode: user.invitedByCode || '',
        createTime: user.createTime
      }
    }
  }
}

/**
 * 更新用户资料
 */
async function updateProfile(openid, userInfo) {
  const userResult = await usersCollection.where({ openid }).get()

  if (userResult.data.length === 0) {
    return { success: false, error: '用户不存在' }
  }

  const user = userResult.data[0]
  const updateData = { updateTime: db.serverDate() }

  const allowedFields = ['nickName', 'avatarUrl', 'phone', 'university', 'major', 'grade']
  allowedFields.forEach(field => {
    if (userInfo[field] !== undefined) {
      updateData[field] = userInfo[field]
    }
  })

  await usersCollection.doc(user._id).update({ data: updateData })

  return {
    success: true,
    message: '更新成功',
    data: updateData
  }
}

/**
 * 获取用户信息
 */
async function getUserInfo(openid) {
  const userResult = await usersCollection.where({ openid }).get()

  if (userResult.data.length === 0) {
    return { success: false, error: '用户不存在' }
  }

  const user = userResult.data[0]

  return {
    success: true,
    data: {
      userId: user._id,
      nickName: user.nickName,
      avatarUrl: user.avatarUrl,
      phone: user.phone,
      university: user.university,
      major: user.major,
      grade: user.grade,
      role: user.role || 'user',
      points: user.points || 0,
      totalRecharge: user.totalRecharge || 0,
      inviteCode: user.inviteCode || '',
      invitedByCode: user.invitedByCode || '',
      createTime: user.createTime
    }
  }
}

/**
 * 获取积分余额
 */
async function getPoints(openid) {
  const userResult = await usersCollection.where({ openid }).get()

  if (userResult.data.length === 0) {
    return { success: false, error: '用户不存在' }
  }

  const user = userResult.data[0]

  return {
    success: true,
    data: {
      points: user.points || 0,
      totalRecharge: user.totalRecharge || 0
    }
  }
}

/**
 * 获取积分流水
 */
async function getPointRecords(openid, page, pageSize) {
  const skip = (page - 1) * pageSize

  const result = await pointRecordsCollection
    .where({ openid })
    .orderBy('createTime', 'desc')
    .skip(skip)
    .limit(pageSize)
    .get()

  const records = result.data.map(item => ({
    recordId: item._id,
    type: item.type,
    points: item.points,
    balance: item.balance,
    remark: item.remark,
    createTime: item.createTime
  }))

  return { success: true, data: records }
}

/**
 * 绑定手机号（兼容新旧API）
 * 旧API：通过 cloudID 调用 cloud.getOpenData 解密
 * 新API：通过 code 调用 cloud.openapi.phonenumber.getPhoneNumber 换取
 */
async function bindPhone(openid, cloudID, code) {
  try {
    let phone = ''

    if (code) {
      const phoneRes = await cloud.openapi.phonenumber.getPhoneNumber({ code })
      if (phoneRes.errCode === 0 && phoneRes.phoneInfo) {
        phone = phoneRes.phoneInfo.phoneNumber || phoneRes.phoneInfo.purePhoneNumber
      } else {
        return { success: false, error: '获取手机号失败' }
      }
    } else if (cloudID) {
      const result = await cloud.getOpenData({ list: [cloudID] })
      if (result.list && result.list.length > 0) {
        const phoneInfo = result.list[0]
        phone = phoneInfo.data?.phoneNumber || phoneInfo.data?.purePhoneNumber
      }
    }

    if (!phone) {
      return { success: false, error: '获取手机号失败' }
    }

    await usersCollection.where({ openid }).update({
      data: {
        phone,
        updateTime: db.serverDate()
      }
    })

    return { success: true, data: { phone } }
  } catch (err) {
    console.error('绑定手机号失败:', err)
    return { success: false, error: '绑定手机号失败' }
  }
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return code
}

async function generateUniqueInviteCode() {
  for (let i = 0; i < 20; i++) {
    const code = generateCode()
    const exists = await usersCollection.where({ inviteCode: code }).count()
    if (exists.total === 0) return code
  }
  throw new Error('邀请码生成失败，请重试')
}

async function applyInviteCode(openid, inviteCode) {
  if (!inviteCode || inviteCode.length !== 4) {
    return { success: false, error: '请输入正确的4位邀请码' }
  }

  const upperCode = inviteCode.toUpperCase()

  const myUser = await usersCollection.where({ openid }).get()
  if (myUser.data.length === 0) {
    return { success: false, error: '用户不存在' }
  }
  const user = myUser.data[0]

  if (user.invitedByCode) {
    return { success: false, error: '您已绑定过邀请码，不可重复添加' }
  }

  if (user.inviteCode === upperCode) {
    return { success: false, error: '不能使用自己的邀请码' }
  }

  const inviterRes = await usersCollection.where({ inviteCode: upperCode }).get()
  if (inviterRes.data.length === 0) {
    return { success: false, error: '邀请码不存在' }
  }

  const inviter = inviterRes.data[0]
  const now = db.serverDate()

  await usersCollection.doc(user._id).update({
    data: {
      invitedByCode: upperCode,
      updateTime: now
    }
  })

  const newPoints = (inviter.points || 0) + 50
  await usersCollection.doc(inviter._id).update({
    data: {
      points: newPoints,
      updateTime: now
    }
  })

  await pointRecordsCollection.add({
    data: {
      openid: inviter.openid,
      type: 'invite_reward',
      points: 50,
      balance: newPoints,
      remark: `邀请好友注册奖励`,
      createTime: now
    }
  })

  return {
    success: true,
    data: {
      invitedByCode: upperCode,
      message: '邀请码绑定成功！邀请人已获得50积分奖励'
    }
  }
}
