Page({
  data: {
    showContactModal: false,
    remainingSlots: 5,
    statsIn: false,

    showFormModal: false,
    showProgressModal: false,
    showResultModal: false,
    progressPercent: 0,
    progressText: '',
    formData: {
      name: '', score: '', province: '', interests: '',
      strengths: '', preferCity: '', preferType: '', budget: ''
    },
    preferTypeOptions: ['综合类', '理工类', '师范类', '财经类', '医药类', '农林类', '不限制'],
    budgetOptions: ['不考虑费用', '10万以下', '10-20万', '20-30万', '30万以上'],
    pointsConfig: { generateCost: 100 },
    userPoints: 0,
    reportContent: null
  },

  onLoad() {
    this.setData({ remainingSlots: Math.floor(Math.random() * 4) + 3 })
    setTimeout(() => { this.setData({ statsIn: true }) }, 400)
    this.loadUserPoints()
  },

  onShow() {
    this.setData({ remainingSlots: Math.floor(Math.random() * 4) + 3 })
    this.loadUserPoints()
  },

  async loadUserPoints() {
    try {
      const r = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'checkPoints' } })
      if (r.result.success) {
        this.setData({ userPoints: r.result.data.points, pointsConfig: { generateCost: r.result.data.generateCost || 100 } })
      }
    } catch (e) {}
  },

  showForm() {
    if (this.data.userPoints < this.data.pointsConfig.generateCost) {
      wx.showModal({
        title: '积分不足',
        content: 'AI推荐需要 ' + this.data.pointsConfig.generateCost + ' 积分\n当前剩余 ' + this.data.userPoints + ' 积分',
        confirmText: '去充值', cancelText: '取消', confirmColor: '#4f46e5',
        success: r => { if (r.confirm) wx.navigateTo({ url: '/pages/user/user' }) }
      })
      return
    }
    const p = wx.getStorageSync('userInfo') || {}
    this.setData({
      showFormModal: true,
      formData: { name: p.nickName || '', score: '', province: '', interests: '', strengths: '', preferCity: '', preferType: '', budget: '' }
    })
  },

  hideFormModal() { this.setData({ showFormModal: false }) },

  onInputChange(e) {
    this.setData({ ['formData.' + e.currentTarget.dataset.field]: e.detail.value })
  },

  onTypeChange(e) {
    this.setData({ 'formData.preferType': this.data.preferTypeOptions[e.detail.value] })
  },

  onBudgetChange(e) {
    this.setData({ 'formData.budget': this.data.budgetOptions[e.detail.value] })
  },

  isFormValid() {
    const d = this.data.formData
    return d.name && d.score && d.interests && d.strengths
  },

  submitForm() {
    if (!this.isFormValid()) { wx.showToast({ title: '请填写完整信息', icon: 'none' }); return }
    const c = this.data.pointsConfig.generateCost
    wx.showModal({
      title: '确认生成',
      content: '本次推荐将消耗 ' + c + ' 积分\n当前余额：' + this.data.userPoints + ' 积分',
      confirmText: '确认生成', cancelText: '取消', confirmColor: '#4f46e5',
      success: r => { if (r.confirm) this.doSubmit() }
    })
  },

  startProgress() {
    this.setData({ showProgressModal: true, progressPercent: 0, progressText: '正在分析个人兴趣偏好...' })
    const steps = [
      '正在匹配历年录取数据...',
      '正在分析专业就业前景...',
      '正在筛选适配院校层次...',
      '正在生成个性化推荐方案...',
      '推荐报告生成完毕！'
    ]
    let i = 0
    this._pt = setInterval(() => {
      if (i >= steps.length) { clearInterval(this._pt); return }
      this.setData({ progressPercent: Math.round((i + 1) / steps.length * 100), progressText: steps[i] })
      i++
    }, 4000)
  },

  async doSubmit() {
    this.startProgress()
    try {
      const r = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'recommendMajor', formData: this.data.formData } })
      clearInterval(this._pt)
      this.setData({ progressPercent: 100, progressText: '推荐报告生成完毕！' })
      setTimeout(() => {
        this.setData({ showProgressModal: false, showFormModal: false })
        if (r.result.success) {
          this.setData({ showResultModal: true, reportContent: r.result.data.content, userPoints: r.result.data.remainingPoints })
        } else {
          wx.showToast({ title: r.result.error || '推荐失败', icon: 'none' })
        }
      }, 500)
    } catch (e) {
      clearInterval(this._pt)
      this.setData({ showProgressModal: false })
      wx.showToast({ title: '网络错误', icon: 'none' })
    }
  },

  hideResultModal() { this.setData({ showResultModal: false }) },

  showContactModal() {
    this.setData({ showContactModal: true, remainingSlots: Math.floor(Math.random() * 4) + 3 })
  },

  hideContactModal() {
    this.setData({ showContactModal: false })
  },

  onContact(e) {
    console.log('客服会话:', e.detail)
  }
})
