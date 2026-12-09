Page({
  data: {
    pointsConfig: { generateCost: 100 },
    userPoints: 0,

    showFormModal: false,
    formData: { name: '', university: '', major: '', grade: '', gender: '', classRank: '', hasPaper: '否', paperLevel: '', hasCompetition: '否', competitionLevel: '', englishLevel: '', englishScore: '' },
    gradeOptions: ['大一', '大二', '大三上'],

    showTargetFormModal: false,
    targetFormData: {
      name: '', university: '', major: '', grade: '', gender: '',
      classRank: '', hasPaper: '否', paperLevel: '', hasCompetition: '否', competitionLevel: '', hasCamp: '',
      englishLevel: '', englishScore: ''
    },
    englishOptions: ['四级', '六级', '雅思', '托福'],
    genderOptions: ['男', '女'],
    yesNoOptions: ['否', '是'],
    paperLevels: ['SCI一区', 'SCI二区', 'SCI三区/四区', 'EI期刊', '中文核心', '普通期刊/会议'],
    competitionLevels: ['国际级一等奖/特等奖', '国际级二等奖', '国家级一等奖', '国家级二等奖', '国家级三等奖', '省部级奖项', '校级奖项'],
    campOptions: ['都没参加过', '参加过夏令营', '参加过冬令营', '都参加过'],
    showTargetResultModal: false,
    targetReportContent: null,

    showProgressModal: false,
    progressPercent: 0,
    progressText: '正在初始化...',
    progressSteps: [
      { percent: 10, text: '正在分析本校本专业保研历史数据...' },
      { percent: 30, text: '正在评估成绩排名与推免线差距...' },
      { percent: 55, text: '正在根据年级和成果制定补强方案...' },
      { percent: 75, text: '正在匹配学长学姐成功经验...' },
      { percent: 95, text: '正在生成个性化推免评估...' }
    ],

    showResultModal: false,
    reportContent: null,

    showContactModal: false,
    remainingSlots: 7,

    showRechargeModal: false,
    rechargeAmount: 0,
    rechargePrice: 0,
    customRechargePoints: '',
    customRechargePrice: '0.00'
  },

  onLoad(options) {
    this.loadUserPoints()
    if (options.reportId) this.loadReport(options.reportId)
  },
  onShow() { this.loadUserPoints() },

  async loadUserPoints() {
    try {
      const res = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'checkPoints' } })
      if (res.result.success) {
        this.setData({
          userPoints: res.result.data.points,
          pointsConfig: { generateCost: res.result.data.generateCost }
        })
      }
    } catch (err) { console.error('加载积分失败:', err) }
  },

  showForm() {
    if (this.data.userPoints < this.data.pointsConfig.generateCost) {
      const cost = this.data.pointsConfig.generateCost
      const current = this.data.userPoints
      wx.showModal({
        title: '积分不足',
        content: `解锁本校推免分析需要消耗 ${cost} 积分\n您当前剩余 ${current} 积分，还差 ${cost - current} 积分\n\n可以充值积分或绑定邀请码获取免费积分`,
        confirmText: '去充值',
        cancelText: '取消',
        confirmColor: '#7c3aed',
        success: (res) => {
          if (res.confirm) {
            this.setData({ showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' })
          }
        }
      })
      return
    }

    const profile = wx.getStorageSync('userInfo') || {}
    this.setData({
      showFormModal: true,
      formData: {
        name: profile.nickName || '',
        university: profile.university || '',
        major: profile.major || '',
        grade: profile.grade || '',
        gender: '', classRank: '',
        hasPaper: '否', paperLevel: '',
        hasCompetition: '否', competitionLevel: '',
        englishLevel: '', englishScore: ''
      }
    })
  },

  hideFormModal() { this.setData({ showFormModal: false }) },
  onInputChange(e) { this.setData({ [`formData.${e.currentTarget.dataset.field}`]: e.detail.value }) },
  onGradeChange(e) { this.setData({ 'formData.grade': this.data.gradeOptions[e.detail.value] }) },
  onByGenderChange(e) { this.setData({ 'formData.gender': this.data.genderOptions[e.detail.value] }) },
  onByHasPaperChange(e) {
    var val = this.data.yesNoOptions[e.detail.value]
    this.setData({ 'formData.hasPaper': val, 'formData.paperLevel': val === '否' ? '' : this.data.formData.paperLevel })
  },
  onByPaperLevelChange(e) { this.setData({ 'formData.paperLevel': this.data.paperLevels[e.detail.value] }) },
  onByHasCompetitionChange(e) {
    var val = this.data.yesNoOptions[e.detail.value]
    this.setData({ 'formData.hasCompetition': val, 'formData.competitionLevel': val === '否' ? '' : this.data.formData.competitionLevel })
  },
  onByCompetitionLevelChange(e) { this.setData({ 'formData.competitionLevel': this.data.competitionLevels[e.detail.value] }) },
  onByEnglishLevelChange(e) {
    var val = this.data.englishOptions[e.detail.value]
    this.setData({ 'formData.englishLevel': val, 'formData.englishScore': '' })
  },
  onByEnglishScoreInput(e) { this.setData({ 'formData.englishScore': e.detail.value }) },

  showTargetForm() {
    if (this.data.userPoints < this.data.pointsConfig.generateCost) {
      const cost = this.data.pointsConfig.generateCost
      const current = this.data.userPoints
      wx.showModal({
        title: '积分不足',
        content: `解锁目标院校推荐需要消耗 ${cost} 积分\n您当前剩余 ${current} 积分，还差 ${cost - current} 积分\n\n可以充值积分或绑定邀请码获取免费积分`,
        confirmText: '去充值',
        cancelText: '取消',
        confirmColor: '#db2777',
        success: (res) => {
          if (res.confirm) {
            this.setData({ showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' })
          }
        }
      })
      return
    }
    const profile = wx.getStorageSync('userInfo') || {}
    this.setData({
      showTargetFormModal: true,
      targetFormData: {
        name: profile.nickName || '',
        university: profile.university || '',
        major: profile.major || '',
        grade: profile.grade || '',
        gender: '', classRank: '',
        hasPaper: '否', paperLevel: '',
        hasCompetition: '否', competitionLevel: '',
        hasCamp: '',
        englishLevel: '', englishScore: ''
      }
    })
  },
  hideTargetFormModal() { this.setData({ showTargetFormModal: false }) },
  onTargetInput(e) { this.setData({ [`targetFormData.${e.currentTarget.dataset.field}`]: e.detail.value }) },
  onTargetGrade(e) { this.setData({ 'targetFormData.grade': this.data.gradeOptions[e.detail.value] }) },
  onGenderChange(e) { this.setData({ 'targetFormData.gender': this.data.genderOptions[e.detail.value] }) },
  onHasPaperChange(e) {
    const val = this.data.yesNoOptions[e.detail.value]
    this.setData({ 'targetFormData.hasPaper': val, 'targetFormData.paperLevel': val === '否' ? '' : this.data.targetFormData.paperLevel })
  },
  onPaperLevelChange(e) { this.setData({ 'targetFormData.paperLevel': this.data.paperLevels[e.detail.value] }) },
  onHasCompetitionChange(e) {
    const val = this.data.yesNoOptions[e.detail.value]
    this.setData({ 'targetFormData.hasCompetition': val, 'targetFormData.competitionLevel': val === '否' ? '' : this.data.targetFormData.competitionLevel })
  },
  onCompetitionLevelChange(e) { this.setData({ 'targetFormData.competitionLevel': this.data.competitionLevels[e.detail.value] }) },
  onCampChange(e) { this.setData({ 'targetFormData.hasCamp': this.data.campOptions[e.detail.value] }) },
  onTargetEnglishLevelChange(e) {
    var val = this.data.englishOptions[e.detail.value]
    this.setData({ 'targetFormData.englishLevel': val, 'targetFormData.englishScore': '' })
  },
  onTargetEnglishScoreInput(e) { this.setData({ 'targetFormData.englishScore': e.detail.value }) },

  isFormValid() {
    const { name, university, major, grade, classRank, gender } = this.data.formData
    return name && university && major && grade && classRank && gender
  },

  startProgressAnimation() {
    this.setData({ showProgressModal: true, progressPercent: 0, progressText: '正在初始化...' })
    const steps = this.data.progressSteps
    let currentStep = 0
    this.progressTimer = setInterval(() => {
      if (currentStep >= steps.length) { clearInterval(this.progressTimer); return }
      this.setData({ progressPercent: steps[currentStep].percent, progressText: steps[currentStep].text })
      currentStep++
    }, 4000)
  },

  stopProgressAnimation() {
    if (this.progressTimer) { clearInterval(this.progressTimer); this.progressTimer = null }
  },

  submitForm() {
    if (!this.isFormValid()) { wx.showToast({ title: '请填写所有必填信息', icon: 'none' }); return }
    const cost = this.data.pointsConfig.generateCost
    const remain = this.data.userPoints - cost
    wx.showModal({
      title: '确认生成分析',
      content: `本次生成将消耗 ${cost} 积分\n当前余额：${this.data.userPoints} 积分\n生成后剩余：${remain} 积分\n\n将根据你的年级和成绩情况，定制专属本校推免策略`,
      confirmText: '确认生成',
      cancelText: '我再想想',
      confirmColor: '#7c3aed',
      success: (res) => {
        if (res.confirm) this.doSubmitForm()
      }
    })
  },

  async doSubmitForm() {
    this.startProgressAnimation()
    const submitData = { ...this.data.formData }
    try {
      const res = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'generateBaoyan', formData: submitData } })
      this.stopProgressAnimation()
      this.setData({ progressPercent: 100, progressText: '评估报告生成完毕！' })
      setTimeout(() => {
        this.setData({ showProgressModal: false })
        const result = res.result
        if (result.success) {
          const content = result.data.content
          this.setData({
            showFormModal: false,
            showProgressModal: false,
            showResultModal: true,
            reportContent: content,
            userPoints: result.data.remainingPoints
          })
        } else if (result.code === 'INSUFFICIENT_POINTS') {
          this.setData({ showProgressModal: false, userPoints: result.data.currentPoints })
          wx.showModal({
            title: '积分不足',
            content: `生成过程中积分不足\n当前剩余 ${result.data.currentPoints} 积分`,
            confirmText: '去充值',
            cancelText: '取消',
            confirmColor: '#7c3aed',
            success: (res) => {
              if (res.confirm) {
                this.setData({ showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' })
              }
            }
          })
        } else {
          this.stopProgressAnimation()
          this.setData({ showProgressModal: false })
          wx.showModal({ title: '生成失败', content: result.error || '生成失败，请重试', showCancel: false })
        }
      }, 600)
    } catch (err) {
      this.stopProgressAnimation()
      this.setData({ showProgressModal: false })
      wx.showModal({ title: '网络错误', content: '请检查网络连接后重试', showCancel: false })
    }
  },

  async loadReport(reportId) {
    wx.showLoading({ title: '加载中...' })
    try {
      const res = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'getReport', reportId } })
      wx.hideLoading()
      if (res.result.success) {
        const data = res.result.data
        if (data.type === 'baoyan_target') {
          this.setData({ showTargetResultModal: true, targetReportContent: data.content })
        } else {
          this.setData({ showResultModal: true, reportContent: data.content })
        }
      } else {
        wx.showToast({ title: '加载失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '加载失败', icon: 'none' })
    }
  },

  hideResultModal() { this.setData({ showResultModal: false }) },

  submitTargetForm() {
    const fd = this.data.targetFormData
    if (!fd.name || !fd.university || !fd.major || !fd.grade || !fd.gender) {
      wx.showToast({ title: '请填写完整信息', icon: 'none' }); return
    }
    const cost = this.data.pointsConfig.generateCost
    const remain = this.data.userPoints - cost
    wx.showModal({
      title: '确认生成推荐',
      content: `本次生成将消耗 ${cost} 积分\n当前余额：${this.data.userPoints} 积分\n生成后剩余：${remain} 积分\n\n将根据你的背景推荐5所目标院校并分析录取条件`,
      confirmText: '确认生成',
      cancelText: '取消',
      confirmColor: '#db2777',
      success: (res) => {
        if (res.confirm) this.doSubmitTargetForm()
      }
    })
  },

  async doSubmitTargetForm() {
    this.startProgressAnimation()
    const submitData = { ...this.data.targetFormData }
    try {
      const res = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'generateBaoyanTarget', formData: submitData } })
      this.stopProgressAnimation()
      this.setData({ progressPercent: 100, progressText: '推荐报告生成完毕！' })
      setTimeout(() => {
        this.setData({ showProgressModal: false })
        const result = res.result
        if (result.success) {
          this.setData({
            showTargetFormModal: false,
            showProgressModal: false,
            showTargetResultModal: true,
            targetReportContent: result.data.content,
            userPoints: result.data.remainingPoints
          })
        } else if (result.code === 'INSUFFICIENT_POINTS') {
          this.setData({ showProgressModal: false, userPoints: result.data.currentPoints })
          wx.showModal({
            title: '积分不足', content: `当前剩余 ${result.data.currentPoints} 积分`,
            confirmText: '去充值', cancelText: '取消', confirmColor: '#db2777',
            success: (res) => { if (res.confirm) this.setData({ showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' }) }
          })
        } else {
          this.stopProgressAnimation(); this.setData({ showProgressModal: false })
          wx.showModal({ title: '生成失败', content: result.error || '生成失败，请重试', showCancel: false })
        }
      }, 600)
    } catch (err) {
      this.stopProgressAnimation(); this.setData({ showProgressModal: false })
      wx.showModal({ title: '网络错误', content: '请检查网络连接后重试', showCancel: false })
    }
  },

  hideTargetResultModal() { this.setData({ showTargetResultModal: false }) },

  showContactModal() { this.setData({ showContactModal: true, remainingSlots: Math.floor(Math.random() * 5) + 3 }) },
  hideContactModal() { this.setData({ showContactModal: false }) },
  onContact(e) { console.log('客服会话:', e.detail) },

  hideRechargeModal() { this.setData({ showRechargeModal: false }) },

  selectRechargePreset(e) {
    const amount = parseInt(e.currentTarget.dataset.amount)
    const price = (amount / 10).toFixed(2)
    this.setData({ rechargeAmount: amount, rechargePrice: price, customRechargePoints: '', customRechargePrice: '0.00' })
  },

  onRechargeCustomInput(e) {
    const val = e.detail.value
    const points = val ? parseInt(val) : 0
    const price = points > 0 ? (points / 10).toFixed(2) : '0.00'
    this.setData({ customRechargePoints: val, customRechargePrice: price, rechargeAmount: points, rechargePrice: price })
  },

  async confirmRecharge() {
    const amount = this.data.rechargeAmount
    if (!amount || amount < 10) { wx.showToast({ title: '最少充值10积分', icon: 'none' }); return }
    wx.showLoading({ title: '发起支付...' })
    try {
      const res = await wx.cloud.callFunction({ name: 'payment', data: { action: 'createCustomRecharge', points: amount } })
      wx.hideLoading()
      const result = res.result
      if (!result.success) { wx.showToast({ title: result.error || '下单失败', icon: 'none' }); return }
      const payment = result.data.payment
      await wx.requestPayment({
        timeStamp: payment.timeStamp, nonceStr: payment.nonceStr,
        package: payment.package, signType: payment.signType, paySign: payment.paySign
      })
      this.setData({ showRechargeModal: false })
      wx.showToast({ title: '充值成功！', icon: 'success' })
      this.loadUserPoints()
    } catch (err) {
      wx.hideLoading()
      if (err.errMsg && err.errMsg.indexOf('cancel') > -1) {
        wx.showToast({ title: '已取消支付', icon: 'none' })
      } else {
        wx.showToast({ title: err.message || '支付失败', icon: 'none' })
      }
    }
  },

  onShareAppMessage() {
    return { title: '保研规划神器 - AI分析推免资格与流程', path: '/pages/baoyan/baoyan' }
  }
})
