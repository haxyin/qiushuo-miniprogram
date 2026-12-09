/**
 * 跨 APPID 云开发数据库迁移脚本
 *
 * 原理：用 @cloudbase/node-sdk 分别连接「源环境」和「目标环境」，
 * 读取源环境集合的全部数据，写入目标环境同名集合。
 *
 * 使用前请填写下方「配置区」。
 */

const tcb = require('@cloudbase/node-sdk')

// ==================== 配置区（请填写） ====================

// 源环境（旧 APPID 的云开发环境）
const SOURCE = {
  env: process.env.CLOUDBASE_SOURCE_ENV,
  secretId: process.env.CLOUDBASE_SOURCE_SECRET_ID,
  secretKey: process.env.CLOUDBASE_SOURCE_SECRET_KEY
}

// 目标环境（新 APPID 的云开发环境）
const TARGET = {
  env: process.env.CLOUDBASE_TARGET_ENV,
  secretId: process.env.CLOUDBASE_TARGET_SECRET_ID,
  secretKey: process.env.CLOUDBASE_TARGET_SECRET_KEY
}

// 需要迁移的集合名（按你的项目实际情况修改）
const COLLECTIONS = [
  'users',
  'reports',
  'pointRecords',
  'orders',
  'pointProducts'
]

// 是否保留原始 _id（true = 保留，false = 由目标库自动生成新 _id）
// 注意：保留 _id 时若目标库已有相同 _id 会报错，需先清空目标集合。
const KEEP_ID = true

// 每批读取/写入的条数
const BATCH_SIZE = 100

// ==================== 以下无需修改 ====================

if (![...Object.values(SOURCE), ...Object.values(TARGET)].every(value => value && value.trim())) {
  throw new Error('请先配置全部 CLOUDBASE_SOURCE_* 和 CLOUDBASE_TARGET_* 环境变量')
}

const srcApp = tcb.init({
  env: SOURCE.env,
  secretId: SOURCE.secretId,
  secretKey: SOURCE.secretKey
})

const dstApp = tcb.init({
  env: TARGET.env,
  secretId: TARGET.secretId,
  secretKey: TARGET.secretKey
})

const srcDb = srcApp.database()
const dstDb = dstApp.database()

/**
 * 读取源集合全部数据（分页）
 */
async function readAll(collectionName) {
  const col = srcDb.collection(collectionName)
  const countRes = await col.count()
  const total = countRes.total || 0

  if (total === 0) return []

  const all = []
  for (let skip = 0; skip < total; skip += BATCH_SIZE) {
    const res = await col.skip(skip).limit(BATCH_SIZE).get()
    all.push(...res.data)
  }
  return all
}

/**
 * 写入目标集合
 */
async function writeAll(collectionName, docs) {
  if (docs.length === 0) return

  const col = dstDb.collection(collectionName)

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = docs.slice(i, i + BATCH_SIZE)

    await Promise.all(
      batch.map(doc => {
        const data = { ...doc }
        if (!KEEP_ID) {
          delete data._id
        }
        return col.add({ data })
      })
    )
  }
}

async function migrateCollection(name) {
  console.log(`\n[迁移] ${name} 开始...`)

  console.log(`  - 读取源环境数据...`)
  const docs = await readAll(name)
  console.log(`  - 共读取 ${docs.length} 条`)

  if (docs.length === 0) {
    console.log(`  - 无数据，跳过`)
    return
  }

  console.log(`  - 写入目标环境...`)
  await writeAll(name, docs)
  console.log(`  - 完成`)
}

async function main() {
  console.log(`源环境: ${SOURCE.env}`)
  console.log(`目标环境: ${TARGET.env}`)
  console.log(`保留 _id: ${KEEP_ID ? '是' : '否'}`)
  console.log(`集合: ${COLLECTIONS.join(', ')}`)

  for (const name of COLLECTIONS) {
    try {
      await migrateCollection(name)
    } catch (err) {
      console.error(`\n[失败] ${name}:`, err.message || err)
    }
  }

  console.log('\n全部迁移任务结束。')
}

main().catch(err => {
  console.error('迁移脚本执行失败:', err)
  process.exit(1)
})
