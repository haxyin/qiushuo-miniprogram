// 云函数入口文件 - 我的档案（含管理员权限）
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const usersCollection = db.collection('users')
const archivesCollection = db.collection('archives')

/**
 * 云函数：我的档案
 *
 * 输入参数：
 * - action: 'getMyArchive' | 'getUserList' | 'uploadArchive'
 * - targetOpenid: 目标用户 openid（uploadArchive 时必填）
 * - archive: 档案数据 { title, content }（uploadArchive 时必填）
 *
 * 权限说明：
 * - getMyArchive：任何已登录用户可调，返回自己的档案 + 是否管理员
 * - getUserList / uploadArchive：仅 role === 'admin' 可调
 */
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  const { action, targetOpenid, archive } = event

  try {
    switch (action) {
      case 'getMyArchive':
        return await getMyArchive(openid)
      case 'getUserList':
        return await getUserList(openid)
      case 'uploadArchive':
        return await uploadArchive(openid, targetOpenid, archive)
      default:
        return { success: false, error: '无效的操作' }
    }
  } catch (err) {
    console.error('档案云函数执行错误:', err)
    return { success: false, error: err.message || '服务器错误' }
  }
}

/**
 * 获取当前用户的角色（user/admin），用户不存在返回 null
 */
async function getRole(openid) {
  const res = await usersCollection.where({ openid }).get()
  if (res.data.length === 0) return null
  return res.data[0].role || 'user'
}

/**
 * 获取当前用户的档案
 * 返回 { success, data: { isAdmin, archive } }
 * archive 为 null 表示管理员尚未上传档案
 */
async function getMyArchive(openid) {
  const role = await getRole(openid)
  if (!role) {
    return { success: false, error: '用户不存在，请先登录' }
  }

  const res = await archivesCollection
    .where({ openid })
    .orderBy('updateTime', 'desc')
    .limit(1)
    .get()

  const archive = res.data.length > 0 ? res.data[0] : null

  return {
    success: true,
    data: {
      isAdmin: role === 'admin',
      archive
    }
  }
}

/**
 * 获取用户列表（仅管理员）
 * 用于管理员选择要给哪个用户上传档案
 */
async function getUserList(openid) {
  const role = await getRole(openid)
  if (role !== 'admin') {
    return { success: false, error: '无权限，仅管理员可操作' }
  }

  const res = await usersCollection
    .orderBy('createTime', 'desc')
    .limit(100)
    .get()

  const users = res.data.map(u => ({
    openid: u.openid,
    nickName: u.nickName,
    university: u.university,
    major: u.major,
    grade: u.grade,
    phone: u.phone
  }))

  return { success: true, data: users }
}

/**
 * 上传/更新档案（仅管理员）
 * 若目标用户已有档案则更新，否则新增
 */
async function uploadArchive(openid, targetOpenid, archive) {
  const role = await getRole(openid)
  if (role !== 'admin') {
    return { success: false, error: '无权限，仅管理员可操作' }
  }

  if (!targetOpenid) {
    return { success: false, error: '请选择目标用户' }
  }

  if (!archive || !archive.title) {
    return { success: false, error: '请填写档案标题' }
  }

  // 校验目标用户存在
  const targetRes = await usersCollection.where({ openid: targetOpenid }).get()
  if (targetRes.data.length === 0) {
    return { success: false, error: '目标用户不存在' }
  }

  const now = db.serverDate()

  // 查询是否已有档案
  const existing = await archivesCollection.where({ openid: targetOpenid }).get()

  if (existing.data.length > 0) {
    const doc = existing.data[0]
    await archivesCollection.doc(doc._id).update({
      data: {
        title: archive.title,
        content: archive.content || {},
        createdBy: openid,
        updateTime: now
      }
    })
    return { success: true, data: { archiveId: doc._id, updated: true } }
  }

  const addRes = await archivesCollection.add({
    data: {
      openid: targetOpenid,
      title: archive.title,
      content: archive.content || {},
      createdBy: openid,
      createTime: now,
      updateTime: now
    }
  })

  return { success: true, data: { archiveId: addRes._id, updated: false } }
}
