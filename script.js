document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const sqlInput = document.getElementById('sqlInput');
    const convertBtn = document.getElementById('convertBtn');
    const codeOutput = document.getElementById('codeOutput');
    const errorMessage = document.getElementById('errorMessage');
    const copyBtn = document.getElementById('copyBtn');
    const clearBtn = document.getElementById('clearBtn');
    
    // Config & Run Elements
    const toggleConfigBtn = document.getElementById('toggleConfigBtn');
    const configContent = document.getElementById('configContent');
    const supabaseUrlInput = document.getElementById('supabaseUrl');
    const supabaseKeyInput = document.getElementById('supabaseKey');
    const runBtn = document.getElementById('runBtn');
    const resultSection = document.getElementById('resultSection');
    const resultOutput = document.getElementById('resultOutput');
    const executionTime = document.getElementById('executionTime');

    // Load saved config
    supabaseUrlInput.value = localStorage.getItem('supabaseUrl') || '';
    supabaseKeyInput.value = localStorage.getItem('supabaseKey') || '';

    // Event Listeners
    toggleConfigBtn.addEventListener('click', () => {
        configContent.classList.toggle('hidden');
    });

    supabaseUrlInput.addEventListener('change', () => localStorage.setItem('supabaseUrl', supabaseUrlInput.value));
    supabaseKeyInput.addEventListener('change', () => localStorage.setItem('supabaseKey', supabaseKeyInput.value));

    convertBtn.addEventListener('click', () => {
        const sql = sqlInput.value.trim();
        if (!sql) {
            showError('请输入 SQL 语句');
            return;
        }
        
        try {
            clearError();
            const supabaseCode = convertSqlToSupabase(sql);
            renderCode(supabaseCode);
        } catch (err) {
            showError(err.message);
        }
    });

    copyBtn.addEventListener('click', () => {
        const code = codeOutput.textContent;
        if (code && code !== '// 等待输入...') {
            navigator.clipboard.writeText(code).then(() => {
                const originalText = copyBtn.textContent;
                copyBtn.textContent = '已复制!';
                setTimeout(() => copyBtn.textContent = originalText, 2000);
            });
        }
    });

    clearBtn.addEventListener('click', () => {
        sqlInput.value = '';
        clearError();
        codeOutput.innerHTML = '<code class="language-javascript">// 等待输入...</code>';
        resultSection.style.display = 'none';
        sqlInput.focus();
    });

    runBtn.addEventListener('click', async () => {
        const url = supabaseUrlInput.value.trim();
        const key = supabaseKeyInput.value.trim();
        const code = codeOutput.textContent;

        if (!url || !key) {
            alert('请先在上方配置 Supabase URL 和 Key');
            configContent.classList.remove('hidden');
            supabaseUrlInput.focus();
            return;
        }

        if (!code || code === '// 等待输入...' || code.includes('// 转换出错')) {
            alert('请先转换有效的 SQL 语句');
            return;
        }

        try {
            runBtn.disabled = true;
            runBtn.textContent = '运行中...';
            resultSection.style.display = 'block';
            resultOutput.textContent = '// 执行中...';
            
            // Initialize Supabase client
            // @ts-ignore
            const client = supabase.createClient(url, key);
            
            // Extract the chain from the code
            // Expected format: "const { data, error } = await supabase.from(...)..."
            // We want to execute: "return client.from(...)..."
            
            // 1. Get raw text
            let rawCode = codeOutput.textContent;
            
            // 2. Remove comments (multi-line and single-line)
            let cleanCode = rawCode
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .replace(/\/\/.*/g, '')
                .trim();
                
            // 3. Find the start of the chain (after 'supabase')
            // Matches: "await supabase.rpc(...)" or "supabase.from(...)"
            const chainMatch = cleanCode.match(/(?:await\s+)?supabase\s*(\.[\s\S]+)/);
            
            if (!chainMatch) {
                // Fallback for simple cases or errors
                if (cleanCode.includes('supabase')) {
                     // Try to strip known prefixes loosely
                     const simpleChain = cleanCode.replace(/^.*?supabase/, '').trim();
                     if (simpleChain.startsWith('.')) {
                         const runQuery = new Function('client', `return client${simpleChain}`);
                         executeAndDisplay(runQuery, client);
                         return;
                     }
                }
                
                alert('无法解析可执行的 Supabase 代码链。请确保代码包含 "supabase.from(...)" 或 "supabase.rpc(...)"');
                runBtn.disabled = false;
                runBtn.textContent = '运行验证';
                return;
            }
            
            const chainCode = chainMatch[1].trim();

            // Create a function to execute the query
            // We pass 'client' as an argument
            const runQuery = new Function('client', `return client${chainCode}`);
            
            executeAndDisplay(runQuery, client);
        } catch (err) {
            resultOutput.textContent = `执行错误: \n${err.message}`;
            console.error(err);
            runBtn.disabled = false;
            runBtn.textContent = '运行验证';
        }
    });
    
    async function executeAndDisplay(runQuery, client) {
        try {
            const startTime = performance.now();
            const result = await runQuery(client);
            const endTime = performance.now();
            
            executionTime.textContent = `耗时: ${(endTime - startTime).toFixed(2)}ms`;
            
            // Format output
            resultOutput.textContent = JSON.stringify(result, null, 2);
        } catch (err) {
            resultOutput.textContent = `执行错误:\n${err.message}`;
            console.error(err);
        } finally {
            runBtn.disabled = false;
            runBtn.textContent = '运行验证';
        }
    }

    function showError(msg) {
        errorMessage.textContent = msg;
        errorMessage.style.display = 'block';
        codeOutput.innerHTML = '<code class="language-javascript">// 转换出错</code>';
    }

    function clearError() {
        errorMessage.textContent = '';
        errorMessage.style.display = 'none';
    }

    function renderCode(code) {
        codeOutput.innerHTML = `<code class="language-javascript">${escapeHtml(code)}</code>`;
    }

    function escapeHtml(text) {
        return text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    // --- Core Conversion Logic ---

    function resolveColumn(col, aliasMap) {
        if (!aliasMap) return col;
        const parts = col.split('.');
        if (parts.length === 2) {
            const alias = parts[0];
            const field = parts[1];
            if (aliasMap[alias]) {
                if (aliasMap[alias].type === 'main') {
                    return field; // 主表字段，去除别名
                } else {
                    return `${aliasMap[alias].table}.${field}`; // JOIN 表字段，替换为表名
                }
            }
        }
        return col;
    }

    function convertSqlToSupabase(sql) {
        // Remove comments (both single line -- and multi-line /* */)
        let cleanSql = sql
            .replace(/\/\*[\s\S]*?\*\//g, '') // Remove multi-line comments
            .replace(/--.*$/gm, '')           // Remove single-line comments
            .trim()
            .replace(/;$/, '');
            
        const firstWord = cleanSql.split(/\s+/)[0].toUpperCase();
        
        switch (firstWord) {
            case 'SELECT': return parseSelect(cleanSql);
            case 'INSERT': return parseInsert(cleanSql);
            case 'UPDATE': return parseUpdate(cleanSql);
            case 'DELETE': return parseDelete(cleanSql);
            default: throw new Error(`不支持的 SQL 操作: ${firstWord}`);
        }
    }

    function parseRpcStrategy(sql, table, aliasMap) {
        // 1. Identify the WHERE clause and separate it from the aggregation logic
        const whereMatch = sql.match(/\s+WHERE\s+(.*?)(?:\s+GROUP\s+BY|$)/i);
        let whereClause = whereMatch ? whereMatch[1] : null;
        
        // Extract the core query parts for the function body
        const selectPart = sql.match(/SELECT\s+(.*?)\s+FROM/i)[1];
        
        // Handle GROUP BY if present
        const groupByMatch = sql.match(/GROUP\s+BY\s+(.*?)(?:\s+ORDER\s+BY|\s+LIMIT|$)/i);
        const groupByPart = groupByMatch ? groupByMatch[1] : null;
        
        // Function name suggestion
        const funcName = `get_${table}_stats`;
        
        // Reconstruct SQL for the function body (without WHERE)
        let simpleFunctionBodySql = `
SELECT
  ${selectPart.replace(/,/g, ',\n  ')}
FROM ... -- (请复制完整的 FROM/JOIN 子句)
`.trim();

        if (groupByPart) {
            simpleFunctionBodySql += `\nGROUP BY ${groupByPart}`;
        }

        // 3. Generate the Comment Block
        let code = `
// Supabase 不直接支持复杂聚合(GROUP BY, SUM, COUNT等)。
// 解决方案: 请在数据库中创建一个 RPC 函数 (Stored Procedure)。
//
// 1. 在 Supabase SQL Editor 中运行以下 SQL:
/*
CREATE OR REPLACE FUNCTION ${funcName}()
RETURNS TABLE (
  -- 请根据实际返回类型调整
  result_data json
) AS $$
  ${simpleFunctionBodySql}
$$ LANGUAGE sql;
*/
// 2. 在前端调用该函数 (支持链式过滤):
const { data, error } = await supabase
  .rpc('${funcName}')`;

        // 4. Append WHERE clause as JS chains
        if (whereClause) {
            code += parseWhere(whereClause, aliasMap);
        }

        // 5. Append ORDER BY / LIMIT if present
        const orderMatch = sql.match(/\s+ORDER\s+BY\s+(.*?)(?:\s+LIMIT|$)/i);
        if (orderMatch) {
             const parts = orderMatch[1].split(',').map(p => p.trim());
             parts.forEach(part => {
                 const [col, dir] = part.split(/\s+/);
                 const ascending = !dir || dir.toUpperCase() === 'ASC';
                 let cleanCol = col.replace(/;$/, ''); // Ensure no trailing semicolon
                 cleanCol = resolveColumn(cleanCol, aliasMap);
                 code += `\n  .order('${cleanCol}', { ascending: ${ascending} })`;
             });
        }
        
        const limitMatch = sql.match(/\s+LIMIT\s+(\d+)/i);
        if (limitMatch) {
            code += `\n  .limit(${limitMatch[1]})`;
        }

        return code;
    }

    function parseSelect(sql) {
        const normSql = sql.replace(/\s+/g, ' ');
        
        // 1. Check for RPC call in FROM (e.g. FROM func(args))
        // Matches: FROM func_name ( args )
        // Note: This regex is simple and assumes balanced parens are handled or args don't contain unescaped parens
        const rpcRegex = /FROM\s+([a-zA-Z0-9_.]+)\s*\((.*?)\)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?/i;
        const rpcMatch = normSql.match(rpcRegex);

        if (rpcMatch) {
            // It's a function call!
            const funcName = rpcMatch[1];
            const argsStr = rpcMatch[2];
            const alias = rpcMatch[3]; // Alias is ignored for RPC call usually, but good to know

            // Parse arguments
            // This is tricky because SQL args can be complex.
            // We'll use a simple splitter for comma, but it might fail on commas inside strings.
            // A better approach is `parseValues` which we already have (or similar logic).
            const args = parseValues(argsStr);
            
            // Construct RPC args object
            // Since we don't know parameter names, we'll generate a placeholder object
            // and add comments for the user to fill in the keys.
            const argsObj = {};
            args.forEach((val, idx) => {
                // Remove type casting like ::TIMESTAMPTZ
                if (typeof val === 'string') {
                    val = val.replace(/::[a-zA-Z0-9_]+/g, '');
                }
                argsObj[`arg${idx + 1}`] = val;
            });
            
            // Format the args object as a string, but we want to customize the output
            // to show user what to do.
            let argsJs = '{\n';
            Object.keys(argsObj).forEach(key => {
                let val = argsObj[key];
                if (typeof val === 'string') {
                    val = `'${val}'`;
                }
                argsJs += `    // "${key}" 是参数名占位符，请根据数据库函数定义的参数名修改\n`;
                argsJs += `    ${key}: ${val},\n`;
            });
            argsJs += '  }';

            let code = `const { data, error } = await supabase\n  .rpc('${funcName}', ${argsJs})`;
            
            // If SELECT is specific, we might need to chain .select()?
            // Usually .rpc() returns data directly, but you can chain .select() on it if it returns table.
            // Let's check columns.
            const selectMatch = normSql.match(/SELECT\s+(.*?)\s+FROM/i);
            let columns = selectMatch ? selectMatch[1].trim() : '*';
            
            if (columns !== '*') {
                 code += `\n  .select('${columns.replace(/'/g, "\\'")}')`;
            } else {
                 // Even for *, explicit select is sometimes good, but .rpc() implies it for table returns.
                 // We'll add .select('*') to be safe and consistent if user wants all columns.
                 code += `\n  .select('*')`;
            }
            
            return code;
        }

        // Extract FROM table and Alias
        // Regex to capture: FROM table [AS] alias
        const fromRegex = /FROM\s+([a-zA-Z0-9_.]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?/i;
        const fromMatch = normSql.match(fromRegex);
        if (!fromMatch) throw new Error('未找到 FROM 子句');
        
        const table = fromMatch[1];
        const mainAlias = fromMatch[2];
        
        const aliasMap = {};
        // Filter out keywords that might be mistaken for aliases if the regex is too greedy or SQL is malformed
        const keywords = ['WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'GROUP', 'ORDER', 'LIMIT', 'ON'];
        if (mainAlias && !keywords.includes(mainAlias.toUpperCase())) {
             aliasMap[mainAlias] = { table, type: 'main' };
        }
        
        // Handle JOINs (Simple Heuristic)
        // We parse JOINs early to populate aliasMap for GROUP BY strategy or standard select
        const joinRegex = /(?:(INNER|LEFT|RIGHT)\s+)?JOIN\s+([a-zA-Z0-9_.]+)(?:\s+(?:AS\s+)?([a-zA-Z0-9_]+))?/gi;
        let match;
        const joins = [];
        // We need to reset lastIndex if we use exec globally, but here we iterate on normSql
        while ((match = joinRegex.exec(normSql)) !== null) {
            const type = match[1] ? match[1].toUpperCase() : 'INNER';
            const joinTable = match[2];
            const joinAlias = match[3];
            
            joins.push({ type, table: joinTable });
            
            if (joinAlias && !keywords.includes(joinAlias.toUpperCase())) {
                 aliasMap[joinAlias] = { table: joinTable, type: 'join' };
            }
        }

        // Check for GROUP BY or Aggregates (Strategy Switch)
        // Regex for aggregates: \b(SUM|AVG|MAX|MIN|COUNT)\s*\(
        if (/\s+GROUP\s+BY\s+/i.test(normSql) || /\b(SUM|AVG|MAX|MIN|COUNT)\s*\(/i.test(normSql)) {
            // Check if it is a simple COUNT(*) which might be handled via count option (not implemented here for simplicity, favoring RPC for all aggregates to be safe)
            return parseRpcStrategy(normSql, table, aliasMap);
        }

        // Extract Columns
        const selectMatch = normSql.match(/SELECT\s+(.*?)\s+FROM/i);
        let columns = selectMatch ? selectMatch[1].trim() : '*';
        
        if (joins.length > 0) {
            if (columns === '*') {
                columns = '*, ' + joins.map(j => `${j.table}(*)`).join(', ');
            } else {
                // Append joined tables if not explicitly selected
                const joinSelects = joins.map(j => {
                    const suffix = j.type === 'INNER' ? '!inner' : '';
                    return `${j.table}${suffix}(*)`;
                });
                columns += ', ' + joinSelects.join(', ');
            }
        }
        
        columns = columns.replace(/\s+/g, ' '); // Normalize spaces (don't remove them entirely)
        
        let code = `const { data, error } = await supabase\n  .from('${table}')\n  .select('${columns.replace(/'/g, "\\'")}')`; // Escape single quotes

        // WHERE
        const whereMatch = normSql.match(/\s+WHERE\s+(.*?)(?:\s+ORDER\s+BY|\s+LIMIT|$)/i);
        if (whereMatch) {
            code += parseWhere(whereMatch[1], aliasMap);
        }

        // ORDER BY
        const orderMatch = normSql.match(/\s+ORDER\s+BY\s+(.*?)(?:\s+LIMIT|$)/i);
        if (orderMatch) {
            const parts = orderMatch[1].split(',').map(p => p.trim());
            parts.forEach(part => {
                const [col, dir] = part.split(/\s+/);
                const ascending = !dir || dir.toUpperCase() === 'ASC';
                let cleanCol = col.replace(/;$/, ''); // Ensure no trailing semicolon
                cleanCol = resolveColumn(cleanCol, aliasMap);
                code += `\n  .order('${cleanCol}', { ascending: ${ascending} })`;
            });
        }

        // LIMIT
        const limitMatch = normSql.match(/\s+LIMIT\s+(\d+)/i);
        if (limitMatch) {
            code += `\n  .limit(${limitMatch[1]})`;
        }

        return code;
    }

    function parseInsert(sql) {
        const insertRegex = /INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*(?:\((.*?)\))?\s*VALUES\s*\((.*?)\)$/i;
        const match = sql.replace(/\s+/g, ' ').match(insertRegex);
        if (!match) throw new Error('无法解析 INSERT 语句');
        
        const [_, table, columnsStr, valuesStr] = match;
        const columns = columnsStr ? columnsStr.split(',').map(c => c.trim()) : [];
        const values = parseValues(valuesStr);
        
        const dataObj = {};
        columns.forEach((col, idx) => {
            dataObj[col] = values[idx];
        });
        
        const jsonStr = JSON.stringify(dataObj, null, 2).replace(/"([^"]+)":/g, '$1:').replace(/"/g, "'");
        return `const { data, error } = await supabase\n  .from('${table}')\n  .insert([${jsonStr}])\n  .select()`;
    }

    function parseUpdate(sql) {
        const updateRegex = /UPDATE\s+([a-zA-Z0-9_]+)\s+SET\s+(.*?)(?:\s+WHERE\s+(.*?))?$/i;
        const match = sql.replace(/\s+/g, ' ').match(updateRegex);
        if (!match) throw new Error('无法解析 UPDATE 语句');
        
        const [_, table, setClause, whereClause] = match;
        const assignments = setClause.split(',').map(s => s.trim());
        const dataObj = {};
        assignments.forEach(assign => {
            const parts = assign.split('=');
            if (parts.length === 2) dataObj[parts[0].trim()] = parseValue(parts[1].trim());
        });
        
        const jsonStr = JSON.stringify(dataObj, null, 2).replace(/"([^"]+)":/g, '$1:').replace(/"/g, "'");
        let code = `const { data, error } = await supabase\n  .from('${table}')\n  .update(${jsonStr})`;
        
        if (whereClause) code += parseWhere(whereClause);
        code += `\n  .select()`;
        return code;
    }

    function parseDelete(sql) {
        const deleteRegex = /DELETE\s+FROM\s+([a-zA-Z0-9_]+)(?:\s+WHERE\s+(.*?))?$/i;
        const match = sql.replace(/\s+/g, ' ').match(deleteRegex);
        if (!match) throw new Error('无法解析 DELETE 语句');
        
        const [_, table, whereClause] = match;
        let code = `const { error } = await supabase\n  .from('${table}')\n  .delete()`;
        
        if (whereClause) code += parseWhere(whereClause);
        return code;
    }

    function parseWhere(whereClause, aliasMap) {
        let code = '';
        
        // Preprocess BETWEEN clauses to avoid splitting on internal AND
        // Handles quoted strings or numbers: col BETWEEN val1 AND val2
        const betweenRegex = /\b([a-zA-Z0-9_."]+)\s+BETWEEN\s+((?:'[^']*')|(?:"[^"]*")|(?:\d+(?:\.\d+)?))\s+AND\s+((?:'[^']*')|(?:"[^"]*")|(?:\d+(?:\.\d+)?))/gi;
        whereClause = whereClause.replace(betweenRegex, "$1 BETWEEN $2 _BETWEEN_AND_ $3");

        // Split by AND (simple split, improved for basic parens could be added)
        const conditions = whereClause.split(/\s+AND\s+/i);
        
        conditions.forEach(cond => {
            cond = cond.trim();
            
            // Handle processed BETWEEN
            if (/\s+BETWEEN\s+/i.test(cond)) {
                const parts = cond.split(/\s+BETWEEN\s+/i);
                const col = resolveColumn(parts[0].trim(), aliasMap);
                const range = parts[1].split('_BETWEEN_AND_');
                
                if (range.length === 2) {
                    const val1Raw = range[0].trim();
                    const val2Raw = range[1].trim();
                    const val1Parsed = parseValue(val1Raw);
                    const val2Parsed = parseValue(val2Raw);
                    
                    // Add quotes back if they were strings, as generated code needs them
                    const val1 = typeof val1Parsed === 'string' ? `'${val1Parsed}'` : val1Parsed;
                    const val2 = typeof val2Parsed === 'string' ? `'${val2Parsed}'` : val2Parsed;
                    
                    code += `\n  .gte('${col}', ${val1})`;
                    code += `\n  .lte('${col}', ${val2})`;
                    return;
                }
            }

            // Check for OR logic (rudimentary support)
            if (/\s+OR\s+/i.test(cond)) {
                // If the condition itself contains OR, try to convert to .or()
                // This is a basic implementation and might fail on complex nested parens
                try {
                    const postgRest = sqlConditionToPostgRest(cond, aliasMap);
                    code += `\n  .or('${postgRest}')`;
                    return;
                } catch (e) {
                    code += `\n  // 复杂 OR 条件无法完全自动转换: ${cond}`;
                }
            }

            // Normal parsing
            if (/\s+IS\s+NULL/i.test(cond)) {
                const col = resolveColumn(cond.split(/\s+/)[0], aliasMap);
                code += `\n  .is('${col}', null)`;
            } else if (/\s+IS\s+NOT\s+NULL/i.test(cond)) {
                const col = resolveColumn(cond.split(/\s+/)[0], aliasMap);
                code += `\n  .not('${col}', 'is', null)`;
            } else if (/\s+IN\s+\(.*\)/i.test(cond)) {
                const parts = cond.match(/(.*?)\s+IN\s+\((.*)\)/i);
                if (parts) {
                    const col = resolveColumn(parts[1].trim(), aliasMap);
                    const vals = parseValues(parts[2]);
                    code += `\n  .in('${col}', [${vals.map(v => typeof v === 'string' ? `'${v}'` : v).join(', ')}])`;
                }
            } else {
                const operatorMap = [
                    { regex: /\s*>=\s*/, method: 'gte' },
                    { regex: /\s*<=\s*/, method: 'lte' },
                    { regex: /\s*!=\s*/, method: 'neq' },
                    { regex: /\s*<>\s*/, method: 'neq' },
                    { regex: /\s*=\s*/, method: 'eq' },
                    { regex: /\s*>\s*/, method: 'gt' },
                    { regex: /\s*<\s*/, method: 'lt' },
                    { regex: /\s+LIKE\s+/i, method: 'like' },
                    { regex: /\s+ILIKE\s+/i, method: 'ilike' }
                ];
                
                let matched = false;
                for (const op of operatorMap) {
                    const parts = cond.split(op.regex);
                    if (parts.length === 2) {
                        const col = resolveColumn(parts[0].trim(), aliasMap);
                        let val = parseValue(parts[1].trim());
                        if (typeof val === 'string') val = `'${val}'`;
                        code += `\n  .${op.method}('${col}', ${val})`;
                        matched = true;
                        break;
                    }
                }
                if (!matched) code += `\n  // 无法解析: ${cond}`;
            }
        });
        return code;
    }

    function sqlConditionToPostgRest(cond, aliasMap) {
        // Convert "id = 1 OR name = 'Bob'" to "id.eq.1,name.eq.Bob"
        const parts = cond.split(/\s+OR\s+/i);
        return parts.map(part => {
            part = part.trim().replace(/^\(|\)$/g, ''); // Remove outer parens
            if (part.includes('=')) {
                const [k, v] = part.split('=').map(s => s.trim());
                return `${resolveColumn(k, aliasMap)}.eq.${parseValue(v)}`;
            }
            if (part.includes('>')) {
                const [k, v] = part.split('>').map(s => s.trim());
                return `${resolveColumn(k, aliasMap)}.gt.${parseValue(v)}`;
            }
            // Add more mappings as needed
            return part; // Fallback
        }).join(',');
    }

    function parseValues(str) {
        if (!str) return [];
        const result = [];
        let current = '';
        let inQuote = false;
        let quoteChar = '';

        for (let i = 0; i < str.length; i++) {
            const char = str[i];
            if ((char === "'" || char === '"') && (i === 0 || str[i-1] !== '\\')) {
                if (inQuote && char === quoteChar) inQuote = false;
                else if (!inQuote) { inQuote = true; quoteChar = char; }
                else current += char;
            } else if (char === ',' && !inQuote) {
                result.push(parseValue(current.trim()));
                current = '';
            } else {
                current += char;
            }
        }
        if (current) result.push(parseValue(current.trim()));
        return result;
    }

    function parseValue(valStr) {
        if ((valStr.startsWith("'") && valStr.endsWith("'")) || 
            (valStr.startsWith('"') && valStr.endsWith('"'))) {
            return valStr.slice(1, -1);
        }
        if (!isNaN(valStr) && valStr !== '') return Number(valStr);
        if (valStr.toLowerCase() === 'true') return true;
        if (valStr.toLowerCase() === 'false') return false;
        return valStr;
    }
});
