# SQL 转 Supabase JS 转换器

这是一个纯前端的工具，旨在帮助开发者快速将标准的 SQL 查询语句转换为 Supabase JavaScript Client (v2) 代码。它不仅支持代码转换，还提供了直接在浏览器中运行和验证生成的 Supabase 代码的功能。

## ✨ 主要功能

*   **SQL 转换**: 支持常见的 SQL 操作：
    *   `SELECT`: 支持列选择、别名、`JOIN` (Inner/Left/Right)、`WHERE` 过滤、`ORDER BY` 排序、`LIMIT` 分页。
    *   `INSERT`: 支持 `INSERT INTO table (cols) VALUES (vals)`。
    *   `UPDATE`: 支持 `UPDATE table SET col=val WHERE ...`。
    *   `DELETE`: 支持 `DELETE FROM table WHERE ...`。
*   **高级特性支持**:
    *   **RPC / 存储过程**: 自动识别 `FROM function_name(args)` 并转换为 `.rpc()` 调用。
    *   **聚合查询**: 智能识别 `GROUP BY` 或聚合函数（如 `SUM`, `COUNT`），生成对应的 `.rpc()` 调用代码建议（因为 Supabase 客户端不直接支持复杂聚合）。
    *   **复杂条件**: 支持 `BETWEEN`、`IN`、`IS NULL`、`IS NOT NULL` 以及基本的 `OR` 逻辑。
    *   **别名处理**: 智能解析表别名（Alias），自动映射到真实的表名或关联表。
*   **实时验证**:
    *   配置 Supabase URL 和 Anon Key。
    *   直接在页面上点击“运行验证”，执行生成的代码并查看返回结果（JSON 格式）和执行耗时。
*   **用户体验**:
    *   一键复制生成的代码。
    *   一键清空输入。
    *   自动保存配置（使用 LocalStorage）。
    *   暗色模式 UI，语法高亮。

## 🚀 使用方法

1.  **打开项目**:
    直接在浏览器中打开 `index.html` 文件即可使用，无需复杂的构建过程。

2.  **输入 SQL**:
    在左侧的“SQL 输入”框中输入标准的 SQL 语句。
    *   示例 1 (查询): `SELECT * FROM users WHERE age > 18 ORDER BY created_at DESC`
    *   示例 2 (连表): `SELECT users.name, posts.title FROM users LEFT JOIN posts ON users.id = posts.user_id`
    *   示例 3 (函数): `SELECT * FROM get_user_stats('2024-01-01')`

3.  **获取代码**:
    点击中间的“转换”按钮，右侧将显示对应的 Supabase JavaScript 代码。

4.  **运行验证 (可选)**:
    *   点击右上角的“显示/隐藏”配置区域。
    *   输入你的 Supabase Project URL 和 Anon Key。
    *   点击“运行验证”按钮，查看实际查询结果。

## 📝 支持的 SQL 语法示例

### 基础查询
```sql
SELECT id, name FROM users WHERE status = 'active' LIMIT 10;
```
转换结果:
```javascript
const { data, error } = await supabase
  .from('users')
  .select('id, name')
  .eq('status', 'active')
  .limit(10)
```

### 关联查询 (JOIN)
```sql
SELECT orders.id, customers.name 
FROM orders 
INNER JOIN customers ON orders.customer_id = customers.id;
```
转换结果:
```javascript
const { data, error } = await supabase
  .from('orders')
  .select('id, customers!inner(*)')
```

### 范围查询 (BETWEEN)
```sql
SELECT * FROM events WHERE date BETWEEN '2024-01-01' AND '2024-12-31';
```
转换结果:
```javascript
const { data, error } = await supabase
  .from('events')
  .select('*')
  .gte('date', '2024-01-01')
  .lte('date', '2024-12-31')
```

### 存储过程 (RPC)
```sql
SELECT * FROM get_repo_stats('kwdb/kwdb', '2025-01-01');
```
转换结果:
```javascript
const { data, error } = await supabase
  .rpc('get_repo_stats', {
    // 参数名占位符提示
    arg1: 'kwdb/kwdb',
    arg2: '2025-01-01',
  })
  .select('*')
```

## 🛠 技术栈

*   HTML5
*   CSS3 (Flexbox/Grid, Dark Theme)
*   JavaScript (ES6+)
*   Supabase JS Client v2 (CDN 引入)

## ⚠️ 注意事项

*   对于复杂的 SQL 聚合（如 `GROUP BY`），工具会建议创建一个数据库函数（RPC），因为 PostgREST（Supabase 的底层引擎）不直接支持在客户端进行任意分组聚合。
*   RPC 调用的参数名无法通过 SQL 自动推断，工具会生成 `arg1`, `arg2` 等占位符，请根据实际数据库函数的参数定义进行修改。
