// pages/archive/archive.js - 我的档案
Page({
  data: {
    loading: true,
    isAdmin: false,
    archive: null,          // 当前用户档案，null 表示管理员尚未上传

    // 上传表单相关
    showUploadModal: false,
    userList: [],
    selectedIndex: -1,
    // 表单字段
    formTitle: '',
    formStudentName: '',
    formOverview: '',
    // 生涯规划四个维度
    dimensions: [
      { title: '学业导航', content: '' },
      { title: '职业探索', content: '' },
      { title: '竞争力打造', content: '' },
      { title: '升学就业出口', content: '' }
    ],
    // 分阶段规划（时间轴）
    stages: [
      { stage: '大一 · 打基础', goals: '', actions: '' },
      { stage: '大二 · 拓视野', goals: '', actions: '' },
      { stage: '大三 · 定方向', goals: '', actions: '' },
      { stage: '大四 · 冲目标', goals: '', actions: '' }
    ],
    milestones: []
  },

  onLoad() {
    this.loadArchive()
  },

  onShow() {
    this.loadArchive()
  },

  // 加载当前用户档案
  async loadArchive() {
    this.setData({ loading: true })
    try {
      const res = await wx.cloud.callFunction({
        name: 'archive',
        data: { action: 'getMyArchive' }
      })
      const result = res.result
      if (result.success) {
        this.setData({
          loading: false,
          isAdmin: result.data.isAdmin,
          archive: result.data.archive
        })
      } else {
        this.setData({ loading: false })
        wx.showToast({ title: result.error || '加载失败', icon: 'none' })
      }
    } catch (err) {
      this.setData({ loading: false })
      console.error('加载档案失败:', err)
      wx.showToast({ title: '加载失败，请重试', icon: 'none' })
    }
  },

  // 打开上传弹窗（仅管理员）
  async openUploadModal() {
    if (!this.data.isAdmin) return

    this.setData({
      showUploadModal: true,
      selectedIndex: -1,
      formTitle: '',
      formStudentName: '',
      formOverview: '',
      dimensions: [
        { title: '学业导航', content: '' },
        { title: '职业探索', content: '' },
        { title: '竞争力打造', content: '' },
        { title: '升学就业出口', content: '' }
      ],
      stages: [
        { stage: '大一 · 打基础', goals: '', actions: '' },
        { stage: '大二 · 拓视野', goals: '', actions: '' },
        { stage: '大三 · 定方向', goals: '', actions: '' },
        { stage: '大四 · 冲目标', goals: '', actions: '' }
      ],
      milestones: []
    })

    // 拉取用户列表
    try {
      const res = await wx.cloud.callFunction({
        name: 'archive',
        data: { action: 'getUserList' }
      })
      if (res.result.success) {
        this.setData({ userList: res.result.data })
      } else {
        wx.showToast({ title: res.result.error || '获取用户列表失败', icon: 'none' })
      }
    } catch (err) {
      console.error('获取用户列表失败:', err)
      wx.showToast({ title: '获取用户列表失败', icon: 'none' })
    }
  },

  closeUploadModal() {
    this.setData({ showUploadModal: false })
  },

  // 选择目标用户
  onSelectUser(e) {
    const index = parseInt(e.detail.value)
    const user = this.data.userList[index]
    this.setData({
      selectedIndex: index,
      formStudentName: (user.nickName || '') + (user.university ? ' · ' + user.university : '')
    })
  },

  // 通用输入
  onFormInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [field]: e.detail.value })
  },

  // 维度内容输入
  onDimensionInput(e) {
    const index = e.currentTarget.dataset.index
    this.setData({ [`dimensions[${index}].content`]: e.detail.value })
  },

  // 阶段输入
  onStageInput(e) {
    const index = e.currentTarget.dataset.index
    const field = e.currentTarget.dataset.field
    this.setData({ [`stages[${index}].${field}`]: e.detail.value })
  },

  // 里程碑输入
  onMilestoneInput(e) {
    const index = e.currentTarget.dataset.index
    const field = e.currentTarget.dataset.field
    this.setData({ [`milestones[${index}].${field}`]: e.detail.value })
  },

  // 新增里程碑
  addMilestone() {
    const milestones = this.data.milestones.concat([{ time: '', event: '' }])
    this.setData({ milestones })
  },

  // 删除里程碑
  removeMilestone(e) {
    const index = e.currentTarget.dataset.index
    const milestones = this.data.milestones.filter((_, i) => i !== index)
    this.setData({ milestones })
  },

  // 提交上传
  async submitUpload() {
    if (this.data.selectedIndex < 0) {
      wx.showToast({ title: '请选择目标用户', icon: 'none' })
      return
    }
    if (!this.data.formTitle.trim()) {
      wx.showToast({ title: '请填写档案标题', icon: 'none' })
      return
    }

    const targetOpenid = this.data.userList[this.data.selectedIndex].openid

    const content = {
      studentName: this.data.formStudentName,
      overview: this.data.formOverview,
      dimensions: this.data.dimensions.filter(d => d.content.trim()),
      stages: this.data.stages.filter(s => s.goals.trim() || s.actions.trim()),
      milestones: this.data.milestones.filter(m => m.time.trim() || m.event.trim())
    }

    wx.showLoading({ title: '上传中...' })
    try {
      const res = await wx.cloud.callFunction({
        name: 'archive',
        data: {
          action: 'uploadArchive',
          targetOpenid,
          archive: { title: this.data.formTitle, content }
        }
      })
      wx.hideLoading()
      if (res.result.success) {
        wx.showToast({ title: '上传成功', icon: 'success' })
        this.setData({ showUploadModal: false })
        this.loadArchive()
      } else {
        wx.showToast({ title: res.result.error || '上传失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error('上传档案失败:', err)
      wx.showToast({ title: '上传失败，请重试', icon: 'none' })
    }
  },

  preventTouchMove() {},

  onShareAppMessage() {
    return { title: '我的大学成长档案', path: '/pages/archive/archive' }
  }
})
