// pages/kaoyan/kaoyan.js - V3 进度条+PDF版本

Page({
  data: {
    videoUrl: 'https://example.com/kaoyan-intro.mp4',
    videoPoster: 'https://picsum.photos/750/400?random=video',
    pdfList: [
      { id: 1, title: '2025考研报考指南', desc: '全流程解析', url: 'https://example.com/pdf/guide.pdf' },
      { id: 2, title: '考研英语高频词汇', desc: '5500核心词汇', url: 'https://example.com/pdf/vocabulary.pdf' },
      { id: 3, title: '数学一历年真题', desc: '2015-2024年真题', url: 'https://example.com/pdf/math.pdf' },
      { id: 4, title: '政治复习规划表', desc: '科学安排', url: 'https://example.com/pdf/politics.pdf' }
    ],
    pointsConfig: { generateCost: 100 },
    userPoints: 0,
    isGenerating: false,
    showFormModal: false,
    formData: { name: '', university: '', major: '', targetMajor: '', degreeType: '', targetCity: '', grade: '', examYear: '', englishLevel: '', phone: '', targetScore: '', classRank: '', confusionSupplement: '' },
    gradeOptions: ['大一', '大二', '大三', '大四', '已毕业', '二战/在职'],
    yearOptions: ['2025', '2026', '2027', '2028', '2029', '2030'],
    englishOptions: ['四级', '六级', '雅思', '托福', '专四', '专八', '无'],
    degreeOptions: ['专硕', '学硕'],
    confusionGroup1: [
      { key: 'a_pressure', label: '害怕院校压分&内幕' },
      { key: 'school', label: '不知道选什么学校' },
      { key: 'a_master_type', label: '纠结学硕&专硕' },
      { key: 'cross', label: '跨专业没信心' },
      { key: 'interview', label: '复试面试担忧' },
      { key: 'major', label: '专业课无从下手' }
    ],
    confusionGroup2: [
      { key: 'math', label: '数学基础差' },
      { key: 'b_time_plan', label: '不会制定学习计划' },
      { key: 'english', label: '英语基础薄弱' },
      { key: 'material', label: '资料太多不懂筛选' },
      { key: 'b_routine', label: '日常作息混乱' }
    ],
    selectedConfusions: [],
    selectedConfusionMap: {},
    
    // 进度条相关
    showProgressModal: false,
    progressPercent: 0,
    progressText: '正在初始化...',
    progressSteps: [
      { percent: 5,  text: '正在匹配往年上岸学长学姐数据...' },
      { percent: 15, text: '正在梳理您的个人基础与优势...' },
      { percent: 30, text: '正在结合目标院校分析录取规律...' },
      { percent: 50, text: '正在编制个性化各阶段复习计划...' },
      { percent: 70, text: '正在筛选最优院校与备选方案...' },
      { percent: 85, text: '正在汇总必备资料清单与时间节点...' },
      { percent: 95, text: '正在生成精美排版报告...' }
    ],
    
    // 结果相关
    showResultModal: false,
    currentReportId: '',
    reportContent: null,
    
    // 其他弹窗
    showContactModal: false,
    remainingSlots: 7,
    showPointsModal: false,
    needPoints: 0,
    
    // 充值弹窗
    showRechargeModal: false,
    rechargeAmount: 0,
    rechargePrice: 0,
    customRechargePoints: '',
    customRechargePrice: '0.00',

    // 分数线弹窗
    showScoreModal: false,
    currentSchool: {},

    // 复录比弹窗
    showRatioModal: false,
    currentRatioSchool: {}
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

  previewPdf(e) {
    const { url, title } = e.currentTarget.dataset
    wx.showLoading({ title: '加载中...' })
    wx.downloadFile({
      url,
      success: (res) => {
        wx.hideLoading()
        if (res.statusCode === 200) {
          wx.openDocument({ filePath: res.tempFilePath, showMenu: true, fail: () => wx.showToast({ title: '预览失败', icon: 'none' }) })
        }
      },
      fail: () => { wx.hideLoading(); wx.showModal({ title: '提示', content: `「${title}」需要配置真实文件地址`, showCancel: false }) }
    })
  },

  goToBaoyan() {
    wx.navigateTo({ url: '/pages/baoyan/baoyan' })
  },

  showAiForm() {
    if (this.data.userPoints < this.data.pointsConfig.generateCost) {
      this.showRecharge()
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
        phone: profile.phone || '',
        targetMajor: '',
        degreeType: '',
        targetCity: '',
        examYear: '',
        englishLevel: '',
        targetScore: '',
        classRank: '',
        confusionSupplement: ''
      },
      selectedConfusions: [],
      selectedConfusionMap: {}
    })
  },
  hideFormModal() { this.setData({ showFormModal: false }) },
  onInputChange(e) { this.setData({ [`formData.${e.currentTarget.dataset.field}`]: e.detail.value }) },
  onGradeChange(e) { this.setData({ 'formData.grade': this.data.gradeOptions[e.detail.value] }) },
  onYearChange(e) { this.setData({ 'formData.examYear': this.data.yearOptions[e.detail.value] }) },
  onEnglishChange(e) { this.setData({ 'formData.englishLevel': this.data.englishOptions[e.detail.value] }) },
  onDegreeChange(e) { this.setData({ 'formData.degreeType': this.data.degreeOptions[e.detail.value] }) },

  toggleConfusion(e) {
    const { key } = e.currentTarget.dataset
    const map = { ...this.data.selectedConfusionMap }
    let selected = [...this.data.selectedConfusions]
    if (map[key]) {
      delete map[key]
      selected = selected.filter(k => k !== key)
    } else {
      map[key] = true
      selected.push(key)
    }
    this.setData({ selectedConfusions: selected, selectedConfusionMap: map })
  },

  isFormValid() {
    const { name, university, major, targetMajor, degreeType, grade, examYear, targetScore, phone } = this.data.formData
    return name && university && major && targetMajor && degreeType && grade && examYear && targetScore && phone && /^1[3-9]\d{9}$/.test(phone)
  },

  // 开始进度条动画
  startProgressAnimation() {
    this.setData({ showProgressModal: true, progressPercent: 0, progressText: '正在初始化...' })
    
    const steps = this.data.progressSteps
    let currentStep = 0
    
    this.progressTimer = setInterval(() => {
      if (currentStep >= steps.length) {
        clearInterval(this.progressTimer)
        return
      }
      
      const step = steps[currentStep]
      this.setData({
        progressPercent: step.percent,
        progressText: step.text
      })
      currentStep++
    }, 4000) // 每4秒更新一次，8步 = 32秒，接近实际API响应时间
  },

  // 停止进度条
  stopProgressAnimation() {
    if (this.progressTimer) {
      clearInterval(this.progressTimer)
      this.progressTimer = null
    }
  },

  submitForm() {
    if (!this.isFormValid()) { wx.showToast({ title: '请填写完整信息', icon: 'none' }); return }
    if (this.data.userPoints < this.data.pointsConfig.generateCost) {
      this.showRecharge()
      return
    }

    const cost = this.data.pointsConfig.generateCost
    const remain = this.data.userPoints - cost
    wx.showModal({
      title: '确认生成报告',
      content: `本次生成将消耗 ${cost} 积分\n当前余额：${this.data.userPoints} 积分\n生成后剩余：${remain} 积分\n\n报告包含完整复习计划、院校推荐、资料清单等`,
      confirmText: '确认生成',
      cancelText: '我再想想',
      confirmColor: '#ff6d00',
      success: (res) => {
        if (res.confirm) {
          this.doSubmitForm()
        }
      }
    })
  },

  async doSubmitForm() {
    this.startProgressAnimation()

    const submitData = {
      ...this.data.formData,
      selectedConfusions: this.data.selectedConfusions
    }

    try {
      const res = await wx.cloud.callFunction({ 
        name: 'aiplan', 
        data: { action: 'generate', formData: submitData }
      })
      
      // 完成进度条
      this.stopProgressAnimation()
      this.setData({ progressPercent: 100, progressText: '报告生成完毕！' })
      setTimeout(() => {
        this.setData({ showProgressModal: false })
        
        const result = res.result
        if (result.success) {
          const content = result.data.content
          if (content.schools && content.schools.length > 0) {
            content.schools.forEach(s => {
              s.tagClass = s.recommendationLevel === '保' ? 'tag-safe' : s.recommendationLevel === '冲' ? 'tag-challenge' : 'tag-steady'
            })
          }
          this.setData({
            showFormModal: false,
            showResultModal: true,
            currentReportId: result.data.reportId,
            reportContent: content,
            userPoints: result.data.remainingPoints
          })
        } else if (result.code === 'INSUFFICIENT_POINTS') {
          this.setData({ userPoints: result.data.currentPoints })
          this.showRecharge()
        } else {
          wx.showModal({
            title: '生成失败',
            content: result.error || '生成失败，请重试',
            showCancel: false
          })
        }
      }, 500)
    } catch (err) { 
      this.stopProgressAnimation()
      this.setData({ showProgressModal: false })
      console.error('生成失败:', err)
      wx.showModal({
        title: '生成失败',
        content: err.message || '生成失败，请重试',
        showCancel: false
      })
    }
  },

  async loadReport(reportId) {
    wx.showLoading({ title: '加载中...' })
    try {
      const res = await wx.cloud.callFunction({ name: 'aiplan', data: { action: 'getReport', reportId } })
      wx.hideLoading()
      if (res.result.success) {
        const data = res.result.data
        const content = data.content
        if (content.schools && content.schools.length > 0) {
          content.schools.forEach(s => {
            s.tagClass = s.recommendationLevel === '保' ? 'tag-safe' : s.recommendationLevel === '冲' ? 'tag-challenge' : 'tag-steady'
          })
        }
        this.setData({
          showResultModal: true,
          currentReportId: reportId,
          formData: data.formData,
          reportContent: content
        })
      }
    } catch (err) { wx.hideLoading(); wx.showToast({ title: '加载失败', icon: 'none' }) }
  },

  hideResultModal() { this.setData({ showResultModal: false }) },
  hideScoreModal() { this.setData({ showScoreModal: false }) },

  showRatioModal(e) {
    const idx = e.currentTarget.dataset.index
    const schools = this.data.reportContent.schools
    if (schools && schools[idx]) {
      this.setData({ 
        showRatioModal: true, 
        currentRatioSchool: schools[idx] 
      })
    }
  },
  hideRatioModal() { this.setData({ showRatioModal: false }) },

  hidePointsModal() { this.setData({ showPointsModal: false }) },
  showRecharge() {
    const cost = this.data.pointsConfig.generateCost
    const current = this.data.userPoints
    wx.showModal({
      title: '积分不足',
      content: `生成规划报告需要消耗 ${cost} 积分\n您当前剩余 ${current} 积分，还差 ${cost - current} 积分\n\n可以充值积分或绑定邀请码获取免费积分`,
      confirmText: '去充值',
      cancelText: '取消',
      confirmColor: '#ff6d00',
      success: (res) => {
        if (res.confirm) {
          this.setData({ showPointsModal: false, showRechargeModal: true, rechargeAmount: 0, rechargePrice: 0, customRechargePoints: '', customRechargePrice: '0.00' })
        }
      }
    })
  },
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
      const res = await wx.cloud.callFunction({
        name: 'payment',
        data: { action: 'createCustomRecharge', points: amount }
      })
      wx.hideLoading()
      const result = res.result
      if (!result.success) { wx.showToast({ title: result.error || '下单失败', icon: 'none' }); return }

      const payment = result.data.payment
      await wx.requestPayment({
        timeStamp: payment.timeStamp,
        nonceStr: payment.nonceStr,
        package: payment.package,
        signType: payment.signType,
        paySign: payment.paySign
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

  showScoreModal(e) {
    const idx = e.currentTarget.dataset.index
    const schools = this.data.reportContent.schools
    if (schools && schools[idx]) {
      this.setData({ 
        showScoreModal: true, 
        currentSchool: schools[idx] 
      })
    }
  },

  showContactModal() { this.setData({ showContactModal: true, remainingSlots: Math.floor(Math.random() * 5) + 3 }) },
  hideContactModal() { this.setData({ showContactModal: false }) },
  onContact(e) { console.log('客服会话:', e.detail) },

  onShareAppMessage() { 
    return { 
      title: '考研规划神器 - AI生成专属备考方案', 
      path: '/pages/kaoyan/kaoyan' 
    } 
  }
})
