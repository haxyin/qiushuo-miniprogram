// pages/user/user.js - V2 积分版本

const app = getApp()

Page({
  data: {
    isLoggedIn: false,
    userInfo: {
      userId: '', nickName: '', avatarUrl: '', phone: '',
      university: '', major: '', grade: '', points: 0, totalRecharge: 0,
      inviteCode: '', invitedByCode: ''
    },
    reportCount: 0, orderCount: 0, paidCount: 0,
    statsItems: [
      { key: 'reports', value: 0, label: '报告' },
      { key: 'orders', value: 0, label: '订单' },
      { key: 'points', value: 0, label: '积分' }
    ],
    showReports: false, reports: [],
    showOrders: false, orders: [],
    showEditModal: false,
    isNewLogin: false,
    editForm: { nickName: '', avatarUrl: '', university: '', major: '', grade: '', phone: '', invitedByCode: '' },
    gradeOptions: ['大一', '大二', '大三', '大四', '已毕业', '二战/在职'],
    showRechargeModal: false, pointProducts: [], selectedProduct: '', isPaying: false,
    rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00'
  },

  onLoad() { this.checkLoginStatus() },
  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
    if (this.data.isLoggedIn) this.loadUserData()
  },

  checkLoginStatus() {
    const userInfo = wx.getStorageSync('userInfo')
    if (userInfo && userInfo.userId) {
      this.setData({ isLoggedIn: true, userInfo })
      this.loadUserData()
    }
  },

  async loadUserData() {
    wx.showLoading({ title: '加载中...' })
    try {
      const [userRes, reportsRes, ordersRes] = await Promise.all([
        this.getUserInfo(), this.getReports(), this.getOrders()
      ])
      wx.hideLoading()
      if (userRes.success) {
        this.setData({ userInfo: { ...this.data.userInfo, ...userRes.data } })
        wx.setStorageSync('userInfo', this.data.userInfo)
      }
      if (reportsRes.success) {
        const reports = reportsRes.data.map(item => {
          const typeInfo = this.getReportTypeInfo(item.type)
          const name = (item.formData && item.formData.name) ? item.formData.name : ''
          return {
            ...item,
            title: name + typeInfo.typeText,
            tagText: typeInfo.tagText,
            tagClass: typeInfo.tagClass,
            createTimeStr: this.formatTime(item.createTime)
          }
        })
        this.setData({ reports, reportCount: reports.length })
      }
      if (ordersRes.success) {
        const orders = ordersRes.data.map(item => ({
          ...item, createTimeStr: this.formatTime(item.createTime)
        }))
        this.setData({ orders, orderCount: orders.length })
      }
      this.setData({
        statsItems: [
          { key: 'reports', value: this.data.reportCount, label: '报告' },
          { key: 'orders', value: this.data.orderCount, label: '订单' },
          { key: 'points', value: this.data.userInfo.points || 0, label: '积分' }
        ]
      })
    } catch (err) { wx.hideLoading(); console.error('加载数据失败:', err) }
  },

  getUserInfo() {
    return wx.cloud.callFunction({ name: 'user', data: { action: 'getUserInfo' } }).then(res => res.result)
  },
  getReports() {
    return wx.cloud.callFunction({ name: 'aiplan', data: { action: 'getMyReports' } }).then(res => res.result)
  },
  getOrders() {
    return wx.cloud.callFunction({ name: 'payment', data: { action: 'getOrders' } }).then(res => res.result)
  },

  async handleLogin() {
    wx.showLoading({ title: '登录中...' })
    try {
      const res = await wx.cloud.callFunction({
        name: 'user', data: { action: 'login', userInfo: {} }
      })
      wx.hideLoading()
      if (res.result.success) {
        const userData = res.result.data
        this.setData({
          isLoggedIn: true,
          userInfo: {
            userId: userData.userId, nickName: userData.nickName || '微信用户',
            avatarUrl: userData.avatarUrl || '', phone: userData.phone || '',
            university: userData.university || '', major: userData.major || '',
            grade: userData.grade || '', points: userData.points || 0, totalRecharge: userData.totalRecharge || 0,
            inviteCode: userData.inviteCode || '', invitedByCode: userData.invitedByCode || ''
          }
        })
        wx.setStorageSync('userInfo', this.data.userInfo)
        wx.showToast({ title: userData.isFirstLogin ? '欢迎加入！赠送200积分' : '登录成功', icon: 'success' })
        this.loadUserData()
        this.setData({ isNewLogin: true })
        this.showEditModal()
      } else {
        wx.showToast({ title: res.result.error || '登录失败', icon: 'none' })
      }
    } catch (err) { wx.hideLoading(); console.error('登录失败:', err); wx.showToast({ title: '登录失败，请重试', icon: 'none' }) }
  },

  handleLogout() {
    wx.showModal({
      title: '提示', content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('userInfo')
          this.setData({ isLoggedIn: false, userInfo: {}, reports: [], orders: [], reportCount: 0, orderCount: 0, paidCount: 0 })
          wx.showToast({ title: '已退出登录', icon: 'success' })
        }
      }
    })
  },

  async showRechargeModal() {
    this.setData({ showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' })
  },
  hideRechargeModal() { this.setData({ showRechargeModal: false }) },

  selectPreset(e) {
    const amount = parseInt(e.currentTarget.dataset.amount)
    const price = (amount / 10).toFixed(2)
    this.setData({ rechargeAmount: amount, rechargePrice: price, customRechargePoints: '', customRechargePrice: '0.00' })
  },

  onCustomPointsInput(e) {
    const val = e.detail.value
    const points = val ? parseInt(val) : 0
    const price = points > 0 ? (points / 10).toFixed(2) : '0.00'
    this.setData({
      customRechargePoints: val,
      customRechargePrice: price,
      rechargeAmount: points,
      rechargePrice: price
    })
  },

  async confirmRechargeV2() {
    const amount = this.data.rechargeAmount
    if (!amount || amount < 10) { wx.showToast({ title: '最少充值10积分', icon: 'none' }); return }

    this.setData({ isPaying: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'payment',
        data: { action: 'createCustomRecharge', points: amount }
      })
      const result = res.result
      if (!result.success) throw new Error(result.error)

      const payment = result.data.payment
      await wx.requestPayment({
        timeStamp: payment.timeStamp,
        nonceStr: payment.nonceStr,
        package: payment.package,
        signType: payment.signType,
        paySign: payment.paySign
      })
      this.setData({ isPaying: false, showRechargeModal: false })
      wx.showToast({ title: '充值成功！', icon: 'success' })
      this.loadUserData()
    } catch (err) {
      this.setData({ isPaying: false })
      if (err.errMsg && err.errMsg.indexOf('cancel') > -1) {
        wx.showToast({ title: '已取消支付', icon: 'none' })
      } else {
        wx.showToast({ title: err.message || '支付失败', icon: 'none' })
      }
    }
  },

  toggleReports() { this.setData({ showReports: !this.data.showReports }) },
  toggleOrders() { this.setData({ showOrders: !this.data.showOrders }) },
  getReportTypeInfo(type) {
    const map = {
      kaoyan_plan: { typeText: '的考研规划', tagText: '考研规划', tagClass: 't-blue' },
      baoyan: { typeText: '的本校推免报告', tagText: '本校推免', tagClass: 't-purple' },
      baoyan_target: { typeText: '的保研报告', tagText: '目标院校', tagClass: 't-pink' },
      assess_chance: { typeText: '的上岸概率测评报告', tagText: '上岸概率测评', tagClass: 't-green' },
      major_recommend: { typeText: '的大学专业推荐', tagText: '专业推荐', tagClass: 't-orange' },
      exam_analysis: { typeText: '的真题解析报告', tagText: '真题解析', tagClass: 't-blue' },
      mock_interview: { typeText: '的模拟面试报告', tagText: '模拟面试', tagClass: 't-purple' },
      transfer_match: { typeText: '的调剂速配报告', tagText: '调剂速配', tagClass: 't-pink' }
    }
    return map[type] || { typeText: '的报告', tagText: '报告', tagClass: 't-blue' }
  },
  viewReport(e) {
    const { id, type } = e.currentTarget.dataset
    const pageMap = {
      baoyan: '/pages/baoyan/baoyan',
      baoyan_target: '/pages/baoyan/baoyan',
      assess_chance: '/pages/assess-chance/assess-chance',
      major_recommend: '/pages/career-planning/career-planning',
      exam_analysis: '/pages/exam-analysis/exam-analysis',
      mock_interview: '/pages/mock-interview/mock-interview',
      transfer_match: '/pages/transfer-match/transfer-match',
      kaoyan_plan: '/pages/kaoyan/kaoyan'
    }
    const url = `${pageMap[type] || '/pages/kaoyan/kaoyan'}?reportId=${id}`
    wx.navigateTo({ url })
  },

  showEditModal() {
    this.setData({
      showEditModal: true,
      editForm: { nickName: this.data.userInfo.nickName, avatarUrl: this.data.userInfo.avatarUrl,
        university: this.data.userInfo.university, major: this.data.userInfo.major, grade: this.data.userInfo.grade,
        phone: this.data.userInfo.phone || '', invitedByCode: this.data.userInfo.invitedByCode || '' }
    })
  },
  hideEditModal() { this.setData({ showEditModal: false, isNewLogin: false }) },
  preventTouchMove() {},
  onEditInput(e) { this.setData({ [`editForm.${e.currentTarget.dataset.field}`]: e.detail.value }) },
  onGradeChange(e) { this.setData({ 'editForm.grade': this.data.gradeOptions[e.detail.value] }) },

  copyInviteCode() {
    wx.setClipboardData({
      data: this.data.userInfo.inviteCode,
      success: () => wx.showToast({ title: '邀请码已复制', icon: 'success' })
    })
  },

  chooseAvatar() {
    wx.chooseMedia({
      count: 1, mediaType: ['image'],
      success: (res) => {
        wx.cloud.uploadFile({
          cloudPath: `avatars/${Date.now()}.jpg`, filePath: res.tempFiles[0].tempFilePath,
          success: (uploadRes) => { this.setData({ 'editForm.avatarUrl': uploadRes.fileID }) }
        })
      }
    })
  },

  async saveProfile() {
    const phone = this.data.editForm.phone
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中...' })
    try {
      const profileData = {
        nickName: this.data.editForm.nickName,
        avatarUrl: this.data.editForm.avatarUrl,
        university: this.data.editForm.university,
        major: this.data.editForm.major,
        grade: this.data.editForm.grade,
        phone: this.data.editForm.phone
      }
      const res = await wx.cloud.callFunction({ name: 'user', data: { action: 'updateProfile', userInfo: profileData } })
      wx.hideLoading()
      if (res.result.success) {
        this.setData({ userInfo: { ...this.data.userInfo, ...profileData }, showEditModal: false })
        wx.setStorageSync('userInfo', this.data.userInfo)
        wx.showToast({ title: '保存成功', icon: 'success' })
      }
    } catch (err) { wx.hideLoading(); wx.showToast({ title: '保存失败', icon: 'none' }) }

    const inviteCode = this.data.editForm.invitedByCode
    if (inviteCode && !this.data.userInfo.invitedByCode) {
      try {
        const invRes = await wx.cloud.callFunction({ name: 'user', data: { action: 'applyInviteCode', inviteCode } })
        if (invRes.result && invRes.result.success) {
          const updatedInfo = { ...this.data.userInfo, invitedByCode: invRes.result.data.invitedByCode }
          this.setData({ userInfo: updatedInfo })
          wx.setStorageSync('userInfo', updatedInfo)
          wx.showToast({ title: '邀请码绑定成功！', icon: 'success' })
        } else {
          wx.showToast({ title: invRes.result?.error || '邀请码无效', icon: 'none' })
        }
      } catch (err) { console.error('绑定邀请码失败:', err) }
    }
  },

  contactService() { wx.showModal({ title: '联系客服', content: '请添加微信：qiushuo_kaoyan', showCancel: false }) },
  showAbout() { wx.showModal({ title: '关于我们', content: '求硕考研陪跑计划\n\n专注大学生考研辅导\n\n版本：2.0.0', showCancel: false }) },

  goArchive() {
    wx.navigateTo({ url: '/pages/archive/archive' })
  },

  formatTime(date) {
    if (!date) return ''
    const d = new Date(date)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  },

  onShareAppMessage() { return { title: '求硕考研陪跑计划', path: '/pages/index/index' } }
})
