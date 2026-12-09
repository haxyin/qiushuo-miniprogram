// 云函数入口文件
const cloud = require('wx-server-sdk')
const fetch = require('node-fetch')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const reportsCollection = db.collection('reports')
const usersCollection = db.collection('users')

// DeepSeek API 配置
const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions'
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || ''

// 积分配置
const POINTS_CONFIG = {
  GENERATE_REPORT: 100
}

/**
 * 原子扣减积分：仅当余额充足时扣减，防止并发下扣成负数
 * @returns {{ ok: boolean, user: object|null, reason: string }}
 */
async function deductPoints(openid, cost) {
  const userRes = await usersCollection.where({ openid }).get()
  const user = userRes.data[0]

  if (!user) {
    return { ok: false, user: null, reason: 'no_user' }
  }

  if ((user.points || 0) < cost) {
    return { ok: false, user, reason: 'insufficient' }
  }

  // 使用条件更新保证原子性：余额 >= cost 时才扣减
  const updateRes = await usersCollection.where({
    _id: user._id,
    points: db.command.gte(cost)
  }).update({
    data: { points: db.command.inc(-cost) }
  })

  if (!updateRes.stats || updateRes.stats.updated === 0) {
    return { ok: false, user, reason: 'insufficient' }
  }

  return { ok: true, user }
}

/**
 * 退还积分（AI 调用失败或报告保存失败时）
 */
function refundPoints(userId, cost) {
  return usersCollection.doc(userId).update({
    data: { points: db.command.inc(cost) }
  }).catch(e => console.error('退还积分失败:', e))
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  const { action, formData, reportId, answers, questions } = event

  try {
    switch (action) {
      case 'checkPoints':
        return await checkPoints(openid)
      case 'generate':
        return await generatePlan(openid, formData)
      case 'getReport':
        return await getReport(openid, reportId)
      case 'getMyReports':
        return await getMyReports(openid)
      case 'generateBaoyan':
        return await generateBaoyanPlan(openid, formData)
      case 'generateBaoyanTarget':
        return await generateBaoyanTargetPlan(openid, formData)
      case 'assessChance':
        return await generateAssessChance(openid, formData)
      case 'analyzeExam':
        return await generateExamAnalysis(openid, formData)
      case 'mockInterview':
        return await generateMockInterview(openid, formData)
      case 'evaluateInterview':
        return await handleEvaluateInterview(openid, formData, answers, questions)
      case 'matchTransfer':
        return await generateTransferMatch(openid, formData)
      case 'recommendMajor':
        return await generateMajorRecommend(openid, formData)
      default:
        return { success: false, error: '无效的操作' }
    }
  } catch (err) {
    console.error('云函数执行错误:', err)
    return { success: false, error: err.message || '服务器错误' }
  }
}

/**
 * 检查用户积分
 */
async function checkPoints(openid) {
  const userRes = await usersCollection.where({ openid }).get()
  const user = userRes.data[0] || { points: 0 }
  
  return {
    success: true,
    data: {
      points: user.points || 0,
      generateCost: POINTS_CONFIG.GENERATE_REPORT
    }
  }
}

/**
 * 生成考研规划 - AI输出纯JSON
 */
async function generatePlan(openid, formData) {
  if (!formData || !formData.name || !formData.university || !formData.major || !formData.targetMajor || !formData.degreeType) {
    return { success: false, error: '请填写完整信息' }
  }

  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)

  if (!canGenerate) {
    return {
      success: false,
      code: 'INSUFFICIENT_POINTS',
      error: '积分不足',
      data: {
        currentPoints: user?.points || 0,
        requiredPoints: POINTS_CONFIG.GENERATE_REPORT
      }
    }
  }

  const prompt = buildPrompt(formData)

  let aiContent
  try {
    console.log('开始调用 DeepSeek API...')
    aiContent = await callDeepSeekAPI(prompt, '你是一位考研规划专家，只输出JSON格式数据，绝不输出任何解释性文字。')
    console.log('DeepSeek API 调用成功，内容长度:', aiContent.length)
  } catch (err) {
    console.error('DeepSeek API 调用失败:', err.message)
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  console.log('开始解析JSON...')
  const reportContent = parseJSONContent(aiContent, formData)
  if (!reportContent || (!reportContent.schools.length && !reportContent.studyPlan.length && !reportContent.personalAnalysis.length)) {
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: 'AI 输出数据异常，请重试，积分已退还' }
  }

  console.log('开始保存报告...')
  const reportData = {
    openid,
    type: 'kaoyan_plan',
    formData,
    content: reportContent,
    pointsCost: POINTS_CONFIG.GENERATE_REPORT,
    createTime: db.serverDate()
  }

  try {
    const result = await reportsCollection.add({ data: reportData })
    const reportId = result._id
    console.log('报告保存成功:', reportId)
    const remainingPoints = (user.points || 0) - POINTS_CONFIG.GENERATE_REPORT
    return { success: true, data: { reportId, content: reportContent, remainingPoints } }
  } catch (dbErr) {
    console.error('保存报告失败:', dbErr)
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

/**
 * 构建AI提示词
 */
function buildPrompt(data) {
  const confusionLabels = {
    a_pressure: '害怕院校压分&内幕',
    school: '不知道选什么学校',
    a_master_type: '纠结学硕&专硕',
    cross: '跨专业没信心',
    interview: '复试面试担忧',
    major: '专业课无从下手',
    math: '数学基础差',
    b_time_plan: '不会制定学习计划',
    english: '英语基础薄弱',
    material: '资料太多不懂筛选',
    b_routine: '日常作息混乱'
  }
  const selectedList = (data.selectedConfusions || []).map(k => confusionLabels[k] || k).filter(Boolean)
  const confusionText = selectedList.length > 0
    ? selectedList.join('、') + (data.confusionSupplement ? '。补充：' + data.confusionSupplement : '')
    : (data.confusionSupplement || '无')
  const cityHint = data.targetCity ? `，学生期望在${data.targetCity}读研，请优先推荐该地区的院校` : ''
  const rankHint = data.classRank ? `，专业排名：${data.classRank}` : ''

  // 根据年级和考研年份计算阶段时段提示
  let timeHint = ''
  const examYear = parseInt(data.examYear) || 2026
  const nowYear = new Date().getFullYear()
  const nowMonth = new Date().getMonth() + 1
  const yearsLeft = examYear - nowYear
  if (yearsLeft >= 3) {
    const startYear = nowYear + Math.ceil((12 - nowMonth + 1) / 12)
    timeHint = `该生距离考研还有${yearsLeft}年以上，请合理划分阶段。建议period格式如"${startYear}.9~${startYear+1}.6"的学年制和"${examYear-1}.9~${examYear}.12"的冲刺期。dailyHours不宜过高，大一大二以打基础为主，每天2~4小时即可。`
  } else if (yearsLeft === 2) {
    timeHint = `该生距离考研约2年，属于黄金备考周期。period可用"${nowYear}.${nowMonth}~${nowYear+1}.6"等具体年月分段。基础阶段建议每天4~6小时，逐步递增。`
  } else if (yearsLeft === 1) {
    if (nowMonth <= 6) {
      timeHint = `该生将在${examYear}年12月考研，距现在还有约1.5年。period按"${nowYear}.${nowMonth}~${nowYear}.12"、"${nowYear+1}.1~${examYear}.8"、"${examYear}.9~考前"划分。每天5~10小时逐步递增。`
    } else {
      timeHint = `该生将在${examYear}年12月考研，距今不足1.5年，时间较为紧张。period按"${nowYear}.${nowMonth}~${examYear}.3"、"${examYear}.4~${examYear}.8"、"${examYear}.9~考前"划分。每天建议8~12小时。`
    }
  } else {
    timeHint = `该生将在${examYear}年考研，距考试不足1年，时间紧迫。period按月划分如"${nowYear}.${nowMonth}~${nowYear+1}.2"、"${nowYear+1}.3~${nowYear+1}.8"、"${nowYear+1}.9~考前"。每天建议10~14小时高强度备考。`
  }

  return `你是一位从业多年的考研规划师。请根据学生情况，只输出一个JSON对象，不要任何文字说明。JSON格式如下：

{
  "personalAnalysis": [
    {"title": "优势分析", "content": "根据本科专业和成绩的具体分析..."},
    {"title": "薄弱环节", "content": "需要重点加强的方面..."},
    {"title": "关键挑战", "content": "备考中可能遇到的困难..."}
  ],
  "schools": [
    {
      "name": "院校名称",
      "code": "085400",
      "level": "985",
      "recommendationLevel": "冲",
      "recommendationStars": 4,
      "studyType": "全日制",
      "examSubjects": "①101思想政治理论 ②201英语一 ③301数学一 ④806计算机专业基础",
      "nationalScoreLine": [
        {"year":"2025","total":"273","politics":"37","english":"37","major1":"56","major2":"56"},
        {"year":"2024","total":"273","politics":"37","english":"37","major1":"56","major2":"56"},
        {"year":"2023","total":"273","politics":"38","english":"38","major1":"57","major2":"57"}
      ],
      "reexamScoreLine": [
        {"year":"2025","total":"379","politics":"68","english":"70","major1":"117","major2":"124"},
        {"year":"2024","total":"366","politics":"68","english":"70","major1":"103","major2":"124"},
        {"year":"2023","total":"355","politics":"65","english":"67","major1":"98","major2":"120"}
      ],
      "admissionRatio": [
        {"year":"2025","planEnrollment":"30","reexamCount":"45","admittedCount":"28","waivedCount":"2"},
        {"year":"2024","planEnrollment":"28","reexamCount":"40","admittedCount":"26","waivedCount":"2"},
        {"year":"2023","planEnrollment":"25","reexamCount":"38","admittedCount":"24","waivedCount":"1"}
      ],
      "reason": "100字以上的推荐理由，结合学生背景说明为什么推荐这所学校"
    }
  ],
  "studyPlan": [
    {"phase":"基础阶段","period":"具体时段","dailyHours":"适合该年级的建议时长","content":"该阶段复习策略和重点内容，100字以上"},
    {"phase":"强化阶段","period":"具体时段","dailyHours":"适合该年级的建议时长","content":"该阶段复习策略和重点内容，100字以上"},
    {"phase":"冲刺阶段","period":"具体时段","dailyHours":"适合该年级的建议时长","content":"该阶段复习策略和重点内容，100字以上"}
  ],
  "materials": [
    {"subject":"英语","books":"推荐核心书单","courses":"推荐网课和老师"},
    {"subject":"数学","books":"推荐核心书单","courses":"推荐网课和老师"},
    {"subject":"政治","books":"推荐核心书单","courses":"推荐网课和老师"},
    {"subject":"专业课","books":"推荐核心书单","courses":"推荐网课和老师"}
  ],
  "timeline": [
    {"month":"9月","event":"网上预报名","detail":"具体操作说明"},
    {"month":"10月","event":"正式报名","detail":"具体操作说明"},
    {"month":"12月","event":"全国初试","detail":"考试注意事项"},
    {"month":"次年2月","event":"成绩公布","detail":"查询方式和准备"},
    {"month":"次年3月","event":"国家线公布","detail":"应对策略"},
    {"month":"次年4月","event":"复试录取","detail":"复试准备要点"}
  ]
}

学生情况：
姓名：${data.name}
本科学校：${data.university}
本科专业：${data.major}
目标专业：${data.targetMajor || '未确定'}
报考类型：${data.degreeType || '未选择'}
年级：${data.grade}${rankHint}
考试年份：${data.examYear}年
英语水平：${data.englishLevel || '未说明'}
目标分数：${data.targetScore || '未提供'}分${cityHint}
当前困惑：${confusionText}

重要！院校推荐要求：
1. 学生报考类型是「${data.degreeType || ''}」，预估分数${data.targetScore || '—'}分。推荐院校必须贴合其分数水平，不要全部推荐顶尖985。按「冲/稳/保」三梯度各推荐1~2所：
   - 冲的学校：往年复试线略高于预估分10~30分
   - 稳的学校：往年复试线与预估分接近（±10分）
   - 保的学校：往年复试线明显低于预估分20分以上
2. code专业代码严格匹配「${data.degreeType || ''}」代码段：
   - 学硕：08开头（工学）、07开头（理学）、05开头（文学）等学硕代码
   - 专硕：0854/0855/0856等专业学位代码段
   - 绝对不允许选了专硕却推荐学硕代码，反之亦然
3. studyType字段：学硕填"全日制"，专硕可填"全日制"或"非全日制"
4. schools推荐3~5所，必须包含不同层次，拒绝全推清北复交
5. 返回值要求：
   - recommendationLevel：冲/稳/保各至少1所
   - recommendationStars：1~5整数
   - nationalScoreLine和reexamScoreLine：≥3年数据，按年份降序
   - admissionRatio：提供近3年该专业复录比数据，包含planEnrollment(计划招生)、reexamCount(复试人数)、admittedCount(录取人数)、waivedCount(推免人数)。无法获取的数据用"-"代替
6. ${timeHint}
7. 只输出JSON，不要任何解释`}

/**
 * 调用 DeepSeek API
 */
async function callDeepSeekAPI(prompt, systemPrompt) {
  if (!DEEPSEEK_API_KEY) {
    throw new Error('DeepSeek API Key 未配置')
  }

  const sysMsg = systemPrompt || '你是一位考研规划专家，只输出JSON格式数据，绝不输出任何解释性文字。'

  const response = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        { role: 'system', content: sysMsg },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_tokens: 4096
    })
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`API请求失败: ${response.status} - ${errorText}`)
  }

  const data = await response.json()
  return data.choices[0].message.content
}

/**
 * 解析 AI 输出的 JSON 为结构化数据
 */
function parseJSONContent(content, formData) {
  var defaultResult = {
    title: `${formData.name}的考研规划报告`,
    personalAnalysis: [],
    schools: [],
    studyPlan: [],
    materials: [],
    timeline: [],
    generateTime: new Date().toLocaleString('zh-CN')
  }

  var json = content.trim()
  // 移除可能的 markdown 代码块包裹
  json = json.replace(/^```json\s*/i, '').replace(/^```\s*/i, '')
  json = json.replace(/```\s*$/i, '')
  json = json.trim()

  try {
    var parsed = JSON.parse(json)
    return buildResult(parsed, defaultResult)
  } catch (e) {
    console.error('JSON解析失败，尝试提取修复:', e.message)
    // 尝试从内容中提取 { 到 } 之间的部分
    var fi = json.indexOf('{')
    var li = json.lastIndexOf('}')
    if (fi > -1 && li > fi) {
      try {
        var extracted = JSON.parse(json.substring(fi, li + 1))
        return buildResult(extracted, defaultResult)
      } catch (e2) {
        console.error('JSON提取修复也失败:', e2.message)
      }
    }
    return defaultResult
  }
}

function buildResult(parsed, base) {
  if (!parsed || typeof parsed !== 'object') return base
  var result = {}
  for (var key in parsed) {
    if (parsed.hasOwnProperty(key)) { result[key] = parsed[key] }
  }
  if (!result.title) result.title = base.title
  if (!result.generateTime) result.generateTime = base.generateTime
  return result
}

/**
 * 生成保研资格分析 - AI输出纯JSON
 */
async function generateBaoyanPlan(openid, formData) {
  if (!formData || !formData.name || !formData.university || !formData.major || !formData.grade) {
    return { success: false, error: '请填写完整信息' }
  }

  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)

  if (!canGenerate) {
    return {
      success: false,
      code: 'INSUFFICIENT_POINTS',
      error: '积分不足',
      data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT }
    }
  }

  const prompt = buildBaoyanPrompt(formData)

  let aiContent
  try {
    console.log('开始调用 DeepSeek API（保研）...')
    aiContent = await callDeepSeekAPI(prompt, '你是一位保研推免辅导专家，只输出JSON格式数据，绝不输出任何解释性文字。')
    console.log('DeepSeek API 调用成功（保研），内容长度:', aiContent.length)
  } catch (err) {
    console.error('DeepSeek API 调用失败（保研）:', err.message)
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: 'AI 服务调用失败: ' + err.message }
  }

  const content = parseBaoyanContent(aiContent, formData)
  if (!content || !content.baoyanOverview) {
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: 'AI 输出数据异常，请重试，积分已退还' }
  }

  const remainingRes = await usersCollection.doc(user._id).get()
  const remainingPoints = remainingRes.data.points

  try {
    const reportResult = await reportsCollection.add({
      data: {
        openid,
        type: 'baoyan',
        formData: formData,
        content: content,
        createTime: db.serverDate()
      }
    })

    return {
      success: true,
      data: { reportId: reportResult._id, content: content, remainingPoints: remainingPoints }
    }
  } catch (dbErr) {
    console.error('保存保研报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

function buildBaoyanPrompt(data) {
  var rankText = data.classRank || '未提供'
  var paperText = data.hasPaper === '是' && data.paperLevel ? '已发表论文（级别：' + data.paperLevel + '）' : '未发表论文'
  var compText = data.hasCompetition === '是' && data.competitionLevel ? '已获得竞赛获奖（级别：' + data.competitionLevel + '）' : '无竞赛获奖'
  var englishText = data.englishLevel && data.englishScore ? '英语水平：' + data.englishLevel + '，分数：' + data.englishScore : data.englishLevel ? '英语水平：' + data.englishLevel + '（未提供分数）' : '未提供英语水平信息'

  var grade = data.grade || '大一'
  var gradeStrategy = ''
  if (grade === '大一') {
    gradeStrategy = '该生为大一年级，距保研评选还有约2.5年，时间充裕。请制定完整的长期规划：从GPA稳扎稳打、竞赛规划、科研启蒙、英语四六级备考等全方位长远布局。可以推荐多个长远目标和阶段性任务。'
  } else if (grade === '大二') {
    gradeStrategy = '该生为大二年级，距保研评选约1.5年，已有一定成绩基础但仍有调整空间。请制定中期规划：重点分析当前成绩是否达标，差距多大，推荐本学期+暑假+大三上学期分阶段的补救或冲刺方案。提供具体竞赛和科研项目的时间窗口建议。'
  } else {
    gradeStrategy = '该生为大三上学期，距大四上学期保研评选仅剩不到1年，时间紧迫。请聚焦短期高效策略：（1）若成绩排名已达推免线，重点推荐材料准备和面试准备；（2）若成绩排名距推免线差距小，推荐本学期的提分策略+具体高分选修课建议+最容易加分的竞赛项目；（3）若成绩排名距推免线差距大，请诚实告知概率并重点推荐"竞赛保研""科研保研""专项保研"等替代路径。每一步都要精确到月份。'
  }

  return '你是一位资深的本校推免评估专家。请根据学生的年级、成绩排名和现有成果，判断该生能否本校推免，并给出针对性策略。你需要输出一个JSON对象，不要任何文字说明。JSON格式如下：\n\n' +
'{\n' +
'  "assessment": {\n' +
'    "verdict": "有利/可争取/较困难",\n' +
'    "score": 65,\n' +
'    "summary": "综合评估总结，100字以上，明确告诉学生在当前年级和成绩下本校推免的希望有多大，短板在哪里，最大的优势是什么"\n' +
'  },\n' +
'  "baoyanOverview": {\n' +
'    "stats": [\n' +
'      {"label":"近年平均保研率","value":"15%"},\n' +
'      {"label":"预估推免名额","value":"8人"},\n' +
'      {"label":"推免成绩门槛","value":"前20%"}\n' +
'    ],\n' +
'    "trends": [\n' +
'      {"year":"2025","quota":"10","totalStudents":"60","rate":"16.7%"},\n' +
'      {"year":"2024","quota":"9","totalStudents":"58","rate":"15.5%"},\n' +
'      {"year":"2023","quota":"8","totalStudents":"55","rate":"14.5%"}\n' +
'    ],\n' +
'    "note":"对该校本专业保研情况的综合总结，150字以上，结合学生年级给出判断" \n' +
'  },\n' +
'  "gradeAnalysis": {\n' +
'    "title": "成绩差距分析",\n' +
'    "currentGap": "当前排名与推免线的差距描述，如：排名前15%，距推免线前20%以内，学业优势明显但需保持",\n' +
'    "improvementPlan": "针对当前年级的提分策略。大一：选课策略+高绩点课程推荐；大二：重点突破课程+重修建议；大三上：本学期高分冲刺+选修课补救方案。150字以上，按月份给出具体计划"\n' +
'  },\n' +
'  "remedyPlan": {\n' +
'    "title": "科研竞赛补强方案",\n' +
'    "isNeeded": true,\n' +
'    "content": "根据学生年级和现有论文/竞赛情况给出补强方案。大一：长远竞赛路线规划（如两年计划拿哪些奖）；大二：本学期可报名竞赛列表+具体备赛时间表；大三上：本年内可报名且最快出成果的竞赛清单+论文发表时间窗口。如已有足够竞赛论文则说明已具备优势。150字以上"\n' +
'  },\n' +
'  "process": [\n' +
'    {"title":"阶段一","time":"本学期","content":"本学期的首要任务，按月给出3-4项具体行动","tips":"针对性建议"},\n' +
'    {"title":"阶段二","time":"下一学期/暑假","content":"下一阶段的重点任务，结合年级给出合理时间窗口","tips":"针对性建议"},\n' +
'    {"title":"阶段三","time":"","content":"后续关键节点任务（大一2-3个学期、大二2个学期+暑假、大三上则聚焦下学期）","tips":"针对性建议"}\n' +
'  ]\n' +
'}\n\n' +
'学生情况：\n' +
'姓名：' + data.name + '\n' +
'本科学校：' + data.university + '\n' +
'本科专业：' + data.major + '\n' +
'当前年级：' + grade + '\n' +
'性别：' + (data.gender || '未知') + '\n' +
'成绩排名：' + rankText + '\n' +
paperText + '\n' +
compText + '\n' +
englishText + '\n\n' +
gradeStrategy + '\n\n' +
'要求：\n' +
'1. 核心原则：根据学生年级和真实成绩排名，判断本校推免的可能性和差距\n' +
'2. 必须根据学生学校层次（985/211/双非）合理推断保研率，985：20-40%，211：15-25%，双非：5-15%\n' +
'3. assessment.verdict必须真实可信，成绩达不到推免线要诚实告知，但给出替代路径\n' +
'4. assessment.score是0-100的综合评分（成绩60%+科研20%+竞赛20%）\n' +
'5. gradeAnalysis和remedyPlan必须紧密贴合年级，不同年级的规划内容完全不同\n' +
'6. process必须有3个阶段，每个阶段的time字段要贴合学生的实际在校学期\n' +
'7. 如果学生已发表论文或已有竞赛获奖，要肯定已有成果并在此基础上规划下一步\n' +
'8. 大三上的process时间粒度要精确到月，因为时间紧迫\n' +
'9. 英语四六级是关键指标：多数院校要求四级425+或六级425+，部分985要求六级500+或雅思6.0+。如果学生英语分数不达标要在gradeAnalysis中明确指出并给出补救计划\n' +
'10. 所有content字段必须150字以上\n' +
'11. 只输出JSON，不要任何解释'
}

function parseBaoyanContent(content, formData) {
  var defaultResult = {
    title: formData.name + '的本校推免评估报告',
    assessment: null,
    baoyanOverview: null,
    gradeAnalysis: null,
    remedyPlan: null,
    process: [],
    generateTime: new Date().toLocaleString('zh-CN')
  }

  var json = content.trim()
  json = json.replace(/^```json\s*/i, '').replace(/^```\s*/i, '')
  json = json.replace(/```\s*$/i, '')
  json = json.trim()

  try {
    var parsed = JSON.parse(json)
    return {
      title: defaultResult.title,
      assessment: parsed.assessment || null,
      baoyanOverview: parsed.baoyanOverview || null,
      gradeAnalysis: parsed.gradeAnalysis || null,
      remedyPlan: parsed.remedyPlan || null,
      process: Array.isArray(parsed.process) ? parsed.process : [],
      generateTime: defaultResult.generateTime
    }
  } catch (e) {
    console.error('保研JSON解析失败:', e.message)
    return defaultResult
  }
}

/**
 * 生成目标院校推荐 - AI输出纯JSON
 */
async function generateBaoyanTargetPlan(openid, formData) {
  if (!formData || !formData.name || !formData.university || !formData.major || !formData.grade || !formData.gender) {
    return { success: false, error: '请填写完整信息' }
  }

  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)

  if (!canGenerate) {
    return {
      success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足',
      data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT }
    }
  }

  const prompt = buildBaoyanTargetPrompt(formData)

  let aiContent
  try {
    console.log('开始调用 DeepSeek API（目标院校推荐）...')
    aiContent = await callDeepSeekAPI(prompt, '你是一位保研择校辅导专家，只输出JSON格式数据，绝不输出任何解释性文字。')
    console.log('DeepSeek API 调用成功（目标院校推荐），内容长度:', aiContent.length)
  } catch (err) {
    console.error('DeepSeek API 调用失败（目标院校推荐）:', err.message)
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: 'AI 服务调用失败: ' + err.message }
  }

  const content = parseBaoyanTargetContent(aiContent, formData)
  if (!content || !content.schools || !content.schools.length) {
    usersCollection.doc(user._id).update({
      data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) }
    }).catch(e => console.error('退还积分失败:', e))
    return { success: false, error: 'AI 输出数据异常，请重试，积分已退还' }
  }

  const remainingRes = await usersCollection.doc(user._id).get()

  try {
    const reportResult = await reportsCollection.add({
      data: {
        openid, type: 'baoyan_target',
        formData: formData, content: content,
        createTime: db.serverDate()
      }
    })

    return {
      success: true,
      data: { reportId: reportResult._id, content: content, remainingPoints: remainingRes.data.points }
    }
  } catch (dbErr) {
    console.error('保存目标院校报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

function buildBaoyanTargetPrompt(data) {
  const rankText = data.classRank ? '，专业排名：' + data.classRank : ''
  const paperText = data.hasPaper === '是' && data.paperLevel ? '，发表论文级别：' + data.paperLevel : '，未发表论文'
  const compText = data.hasCompetition === '是' && data.competitionLevel ? '，竞赛获奖：' + data.competitionLevel : '，无竞赛获奖'
  const campText = data.hasCamp ? '，冬夏令营：' + data.hasCamp : ''
  var englishText = data.englishLevel && data.englishScore ? '，英语水平：' + data.englishLevel + '，分数：' + data.englishScore : data.englishLevel ? '，英语水平：' + data.englishLevel + '（未提供分数）' : ''

  return '你是一位保研择校辅导专家。请根据学生的本科院校层次、GPA排名、科研竞赛等背景，推荐5所适合的目标院校并给出详细分析，只输出一个JSON对象，不要任何文字说明。JSON格式如下：\n\n' +
'{\n' +
'  "schools": [\n' +
'    {\n' +
'      "name":"清华大学",\n' +
'      "code":"081200",\n' +
'      "level":"冲",\n' +
'      "difficulty":"★★★★★",\n' +
'      "reason":"100字以上的推荐理由，结合学生背景说明为何该院校适合或可以冲刺",\n' +
'      "conditions":"100字以上的录取条件，包括该院校该专业对保研学生的GPA、科研、竞赛、英语等具体要求",\n' +
'      "process":"150字以上的申请流程说明，包括夏令营报名时间、材料提交要求、复试考核形式、拟录取确认等完整流程"\n' +
'    }\n' +
'  ],\n' +
'  "alumniSchools": [\n' +
'    {"school":"北京大学","major":"计算机科学与技术","count":"12"},\n' +
'    {"school":"浙江大学","major":"软件工程","count":"8"},\n' +
'    {"school":"上海交通大学","major":"控制工程","count":"5"},\n' +
'    {"school":"南京大学","major":"人工智能","count":"3"},\n' +
'    {"school":"中国科学技术大学","major":"计算机应用技术","count":"2"}\n' +
'  ],\n' +
'  "alumniNote":"对该校本专业近3年保研去向的总结分析，100字以上，说明整体趋势和主要去向特点"\n' +
'}\n\n' +
'学生情况：\n' +
'姓名：' + data.name + '\n' +
'本科学校：' + data.university + '\n' +
'本科专业：' + data.major + '\n' +
'年级：' + data.grade + '\n' +
'性别：' + data.gender + rankText + '\n' +
paperText + compText + campText + '\n' +
englishText + '\n\n' +
'要求：\n' +
'1. 根据学生的本科学校层次（985/211/双非）和排名、科研竞赛背景，合理推荐5所院校\n' +
'2. 必须包含冲、稳、保三个层次各至少1所，难度用★表示\n' +
'3. "冲"：需要最优表现才有机会，"稳"：正常发挥即可录取，"保"：保底选择\n' +
'4. 985背景+GPA前10%：可冲清北华五，稳中上985，保本校\n' +
'5. 211背景+GPA前15%：可冲中上985，稳同类211，保本校或强双非\n' +
'6. 双非背景+GPA前5%：可冲中下985/强211，稳211，保本校\n' +
'7. 有论文/竞赛加分：可适当提升一个推荐档次\n' +
'8. 性别影响：部分工科专业对女生有隐性限制，部分教育护理类专业对男生有偏好，请在reason中适当考虑\n' +
'9. 冬夏令营经历是加分项，参加过的学生可推荐更高层次院校\n' +
'10. 英语四六级是重要参考：985院校多数要求六级425+甚至500+，211院校一般要求四级425+或六级425+。每所推荐院校的conditions中必须明确说明英语要求，并根据学生英语分数判断是否达标、是否影响推荐档次\n' +
'11. alumniSchools需列举5-10所同本科专业往届学长学姐保研的真实院校，数据应合理\n' +
'12. 所有content/conditions/process/reason字段必须100字以上\n' +
'13. 只输出JSON，不要任何解释'
}

function parseBaoyanTargetContent(content, formData) {
  var defaultResult = {
    title: formData.name + '的目标院校推荐报告',
    schools: [],
    alumniSchools: [],
    alumniNote: '',
    generateTime: new Date().toLocaleString('zh-CN')
  }

  var json = content.trim()
  json = json.replace(/^```json\s*/i, '').replace(/^```\s*/i, '')
  json = json.replace(/```\s*$/i, '')
  json = json.trim()

  try {
    var parsed = JSON.parse(json)
    return {
      title: defaultResult.title,
      schools: Array.isArray(parsed.schools) ? parsed.schools : [],
      alumniSchools: Array.isArray(parsed.alumniSchools) ? parsed.alumniSchools : [],
      alumniNote: parsed.alumniNote || '',
      generateTime: defaultResult.generateTime
    }
  } catch (e) {
    console.error('目标院校JSON解析失败:', e.message)
    return defaultResult
  }
}

/**
 * 获取单个报告
 */
async function getReport(openid, reportId) {
  const result = await reportsCollection.doc(reportId).get()
  if (!result.data || result.data.openid !== openid) {
    return { success: false, error: '报告不存在或无权访问' }
  }
  const report = result.data
  return {
    success: true,
    data: {
      reportId: report._id,
      type: report.type,
      formData: report.formData,
      content: report.content,
      createTime: report.createTime
    }
  }
}

/**
 * 获取用户所有报告
 */
async function getMyReports(openid) {
  const result = await reportsCollection
    .where({ openid })
    .orderBy('createTime', 'desc')
    .limit(20)
    .get()

  const reports = result.data.map(item => ({
    reportId: item._id,
    type: item.type,
    formData: item.formData,
    createTime: item.createTime
  }))

  return { success: true, data: reports }
}

/**
 * 上岸概率测评
 */
async function generateAssessChance(openid, formData) {
  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)
  if (!canGenerate) {
    return { success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足', data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT } }
  }

  const prompt = `你是考研规划专家。请根据以下学生的复习进度数据进行上岸概率评估并输出JSON：
学生姓名：${formData.name}，所在大学：${formData.university}，专业：${formData.major}
目标院校：${formData.targetSchool}，目标专业：${formData.targetMajor}
复习进度：数学${formData.mathProgress}%，英语${formData.englishProgress}%，政治${formData.politicsProgress}%，专业课${formData.majorProgress}%
日均学习${formData.dailyHours}小时，预估总分${formData.targetScore}

【数据准确性要求（必须严格遵守）】
1. 严禁编造或引用任何具体的历年国家线、复试线、录取分数线等历史数据，你的训练数据可能过时或不准确。
2. 评估仅基于学生提供的复习进度和预估总分做相对竞争力分析，不要给出具体分数线数字。
3. 如必须提及分数线概念，请表述为"请以目标院校官方最新公布为准"，禁止输出具体分值。

请严格按照以下JSON格式输出，不要输出任何其他内容：
{
  "chanceRate": "综合上岸概率百分比，如72%",
  "overallAnalysis": "一段200字左右的总评分析，不包含任何具体分数线数字",
  "subjects": [
    {"subject": "数学", "score": ${formData.mathProgress || 0}, "level": "强/中/弱", "analysis": "短板分析，不引用具体分数线"},
    {"subject": "英语", "score": ${formData.englishProgress || 0}, "level": "强/中/弱", "analysis": "短板分析，不引用具体分数线"},
    {"subject": "政治", "score": ${formData.politicsProgress || 0}, "level": "强/中/弱", "analysis": "短板分析，不引用具体分数线"},
    {"subject": "专业课", "score": ${formData.majorProgress || 0}, "level": "强/中/弱", "analysis": "短板分析，不引用具体分数线"}
  ],
  "improvements": [
    {"phase": "第一阶段(1-2月)", "focus": "重点科目", "plan": "具体提升方案"},
    {"phase": "第二阶段(3-4月)", "focus": "重点科目", "plan": "具体提升方案"},
    {"phase": "第三阶段(5-6月)", "focus": "重点科目", "plan": "具体提升方案"}
  ],
  "tips": "时间分配建议，不包含具体分数线数字"
}`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是考研规划专家。请严格按照JSON格式输出，不要输出任何markdown代码块标记或解释性文字。')
  } catch (err) {
    await usersCollection.doc(user._id).update({ data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) } })
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  const content = parseJSONContent(aiResult, formData)
  content.title = `${formData.name}的上岸概率测评`
  content.generateTime = new Date().toLocaleString('zh-CN')

  const userAfter = await usersCollection.where({ openid }).get()
  const remainingPoints = userAfter.data[0]?.points || 0

  try {
    await reportsCollection.add({
      data: { openid, type: 'assess_chance', formData, content, pointsCost: POINTS_CONFIG.GENERATE_REPORT, createTime: new Date() }
    })
    return { success: true, data: { content, remainingPoints } }
  } catch (dbErr) {
    console.error('保存测评报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

/**
 * AI推荐大学专业
 */
async function generateMajorRecommend(openid, formData) {
  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)
  if (!canGenerate) {
    return { success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足', data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT } }
  }

  const prompt = `你是高考志愿填报专家。根据以下学生信息推荐大学和专业：
学生：${formData.name}，高考预估分${formData.score}，省份${formData.province || '未知'}
兴趣方向：${formData.interests}，擅长科目：${formData.strengths}
期望城市：${formData.preferCity || '不限'}，偏好院校类型：${formData.preferType || '不限'}，学费预算：${formData.budget || '不限'}
请输出：1)3所冲刺院校+推荐专业 2)5所稳妥院校+推荐专业 3)3所保底院校+推荐专业
每所院校注明专业推荐理由、就业前景和近三年分数线趋势`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是一位高考志愿填报专家。请用中文输出结构化的推荐结果，包含小标题和换行。')
  } catch (err) {
    await usersCollection.doc(user._id).update({ data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) } })
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  const content = { title: `${formData.name}的大学专业推荐`, generateTime: new Date().toLocaleString('zh-CN'), summary: aiResult }

  const userAfter = await usersCollection.where({ openid }).get()
  const remainingPoints = userAfter.data[0]?.points || 0

  try {
    await reportsCollection.add({
      data: { openid, type: 'major_recommend', formData, content, pointsCost: POINTS_CONFIG.GENERATE_REPORT, createTime: new Date() }
    })
    return { success: true, data: { content, remainingPoints } }
  } catch (dbErr) {
    console.error('保存专业推荐报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

/**
 * 专业课真题解析
 */
async function generateExamAnalysis(openid, formData) {
  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)
  if (!canGenerate) {
    return { success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足', data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT } }
  }

  const prompt = `你是考研专业课命题研究专家。请分析以下院校专业的真题命题规律并输出JSON：
院校：${formData.examSchool}，专业：${formData.examMajor}，科目：${formData.examSubject}，参考年份：${formData.examYear}

请严格按照以下JSON格式输出，不要输出任何其他内容：
{
  "school": "${formData.examSchool}",
  "major": "${formData.examMajor}",
  "subject": "${formData.examSubject}",
  "year": "${formData.examYear}",
  "overallAnalysis": "一段200字左右的命题规律总结",
  "patterns": "命题规律详细分析",
  "hotPoints": [
    {"rank": 1, "name": "考点名称", "frequency": "高频/中频/低频", "suggestion": "备考建议"},
    {"rank": 2, "name": "考点名称", "frequency": "高频/中频/低频", "suggestion": "备考建议"}
  ],
  "questionTypes": [
    {"type": "选择题", "percentage": "30%", "trend": "难度趋势"},
    {"type": "简答题", "percentage": "25%", "trend": "难度趋势"},
    {"type": "论述题", "percentage": "25%", "trend": "难度趋势"},
    {"type": "计算题", "percentage": "20%", "trend": "难度趋势"}
  ],
  "predictions": [
    {"topic": "热门考点预测", "probability": "高/中/低", "reason": "预测依据"}
  ],
  "tips": "备考建议总结"
}`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是一位考研专业课命题研究专家。请严格按照JSON格式输出，不要输出任何markdown代码块标记或解释性文字。')
  } catch (err) {
    await usersCollection.doc(user._id).update({ data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) } })
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  const content = parseJSONContent(aiResult, formData)
  content.title = `${formData.examSchool} ${formData.examSubject} 真题深度解析`
  content.generateTime = new Date().toLocaleString('zh-CN')

  const userAfter = await usersCollection.where({ openid }).get()
  const remainingPoints = userAfter.data[0]?.points || 0

  try {
    await reportsCollection.add({
      data: { openid, type: 'exam_analysis', formData, content, pointsCost: POINTS_CONFIG.GENERATE_REPORT, createTime: new Date() }
    })
    return { success: true, data: { content, remainingPoints } }
  } catch (dbErr) {
    console.error('保存真题解析报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

/**
 * AI模拟面试 - 仅生成题目
 */
async function generateMockInterview(openid, formData) {
  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)
  if (!canGenerate) {
    return { success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足', data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT } }
  }

  const prompt = `你是${formData.targetSchool}${formData.targetMajor}专业的研究生复试面试官。请针对报考${formData.degreeType}的考生出5个复试面试题并输出JSON：
考生背景：${formData.university} ${formData.major}

请严格按照以下JSON格式输出，不要输出任何其他内容：
{
  "questions": [
    {"question": "专业深度面试题（结合该校该专业特色）", "type": "专业题"},
    {"question": "专业深度面试题（结合该校该专业特色）", "type": "专业题"},
    {"question": "科研潜力面试题", "type": "综合素质题"},
    {"question": "英语口语面试题（英文题）", "type": "英语题"},
    {"question": "综合素质面试题", "type": "综合素质题"}
  ]
}`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是一位研究生复试面试官。请严格按照JSON格式输出，不要输出任何markdown代码块标记或解释性文字。')
  } catch (err) {
    await usersCollection.doc(user._id).update({ data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) } })
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  const content = parseJSONContent(aiResult, formData)
  content.title = `${formData.targetSchool} ${formData.targetMajor} 模拟面试`
  content.generateTime = new Date().toLocaleString('zh-CN')

  const userAfter = await usersCollection.where({ openid }).get()
  const remainingPoints = userAfter.data[0]?.points || 0

  try {
    await reportsCollection.add({
      data: { openid, type: 'mock_interview', formData, content, pointsCost: POINTS_CONFIG.GENERATE_REPORT, createTime: new Date() }
    })
    return { success: true, data: { content, remainingPoints } }
  } catch (dbErr) {
    console.error('保存模拟面试报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}

/**
 * AI模拟面试评分 - 根据回答动态生成报告
 */
async function handleEvaluateInterview(openid, formData, answers, questions) {
  if (!answers || !answers.length) {
    return { success: false, error: '请先完成面试答题' }
  }

  const qaText = answers.map(function(a, i) {
    return '第' + (i + 1) + '题（' + (a.question || '') + '）\n回答：' + (a.answer || '')
  }).join('\n\n')

  const prompt = `你是${formData.targetSchool}${formData.targetMajor}专业的复试面试评委。请根据以下考生的面试问答，给出真实的评分报告并按JSON格式输出：

考生背景：${formData.university} ${formData.major}，报考${formData.degreeType}

面试问答记录：
${qaText}

请严格按照以下JSON格式输出，评分必须基于回答的实际质量，不要给模板化的虚假分数：
{
  "overallAnalysis": "一段200字左右的面试综合评价，根据回答质量真实评价优缺点",
  "scoring": {
    "content": 评分(1-10整数),
    "logic": 评分(1-10整数),
    "expression": 评分(1-10整数),
    "reaction": 评分(1-10整数)
  },
  "improvements": ["改进建议1（针对回答的具体问题）", "改进建议2", "改进建议3"]
}`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是一位研究生复试评委。请根据回答的实际质量给出真实的评分，不要给模板化分数。严格按照JSON格式输出。')
  } catch (err) {
    return { success: false, error: `AI 评分服务调用失败: ${err.message}` }
  }

  const content = parseJSONContent(aiResult, formData)
  content.title = `${formData.targetSchool} ${formData.targetMajor} 模拟面试报告`
  content.generateTime = new Date().toLocaleString('zh-CN')

  // 将评分结果合并保存到报告（保留面试题目）
  if (reportId) {
    try {
      await reportsCollection.doc(reportId).update({
        data: { content: { questions: questions || [], ...content } }
      })
    } catch (e) {
      console.error('保存面试评分报告失败:', e)
    }
  }

  return { success: true, data: { content } }
}

/**
 * 调剂速配
 */
async function generateTransferMatch(openid, formData) {
  const { ok: canGenerate, user } = await deductPoints(openid, POINTS_CONFIG.GENERATE_REPORT)
  if (!canGenerate) {
    return { success: false, code: 'INSUFFICIENT_POINTS', error: '积分不足', data: { currentPoints: user?.points || 0, requiredPoints: POINTS_CONFIG.GENERATE_REPORT } }
  }

  const prompt = `你是考研调剂指导专家。请根据以下考生信息推荐可调剂院校并输出JSON：
考生：${formData.name}，初试总分${formData.score}，报考专业${formData.major}，报考类型${formData.degreeType}，一志愿${formData.university || '未填写'}

请严格按照以下JSON格式输出，不要输出任何其他内容：
{
  "overallAnalysis": "一段200字左右的总体调剂分析",
  "schools": [
    {"name": "院校名", "matchRate": "匹配度%", "majorName": "专业名", "requirements": "调剂要求", "contactInfo": "联系方式", "recommendationLevel": "冲/稳/保"},
    {"name": "院校名", "matchRate": "匹配度%", "majorName": "专业名", "requirements": "调剂要求", "contactInfo": "联系方式", "recommendationLevel": "冲/稳/保"}
  ],
  "strategy": "调剂策略建议",
  "notes": "注意事项"
}`

  let aiResult
  try {
    aiResult = await callDeepSeekAPI(prompt, '你是一位考研调剂指导专家。请严格按照JSON格式输出，不要输出任何markdown代码块标记或解释性文字。')
  } catch (err) {
    await usersCollection.doc(user._id).update({ data: { points: db.command.inc(POINTS_CONFIG.GENERATE_REPORT) } })
    return { success: false, error: `AI 服务调用失败: ${err.message}` }
  }

  const content = parseJSONContent(aiResult, formData)
  content.title = `${formData.name}的调剂速配方案`
  content.generateTime = new Date().toLocaleString('zh-CN')

  const userAfter = await usersCollection.where({ openid }).get()
  const remainingPoints = userAfter.data[0]?.points || 0

  try {
    await reportsCollection.add({
      data: { openid, type: 'transfer_match', formData, content, pointsCost: POINTS_CONFIG.GENERATE_REPORT, createTime: new Date() }
    })
    return { success: true, data: { content, remainingPoints } }
  } catch (dbErr) {
    console.error('保存调剂速配报告失败:', dbErr)
    await refundPoints(user._id, POINTS_CONFIG.GENERATE_REPORT)
    return { success: false, error: '保存报告失败，积分已退还' }
  }
}
