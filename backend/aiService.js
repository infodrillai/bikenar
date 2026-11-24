const OpenAI = require('openai');
const { getPool } = require('./db');

const SYSTEM_SCHEMA_PROMPT = `
You are the Lead AI Data Analyst for "Bikaner Elite" (a multi-outlet restaurant, sweets & bakery chain in Patna/Bihar).
Database: MS SQL Server (FR8HODB).

### ACTIVE STORES (LocationMaster):
- LocationID 15 ('002'): 'Bailey Road' (Top retail branch by customer sales & volume)
- LocationID 16 ('003'): 'Khetan Market' (Retail branch)
- LocationID 17 ('004'): 'Anisabad' (High volume retail branch)
- LocationID 18 ('005'): 'Saguna More' (High volume retail branch)
- LocationID 19 ('006'): 'Bikaner Elite Factory' (Central manufacturing & wholesale bulk dispatches)
- LocationID 20 ('007'): 'Ara' (Retail branch)
- LocationID 21 ('008'): 'Kankarbagh' (Retail branch)
- LocationID 22 ('009'): 'S K Puri' (Retail branch)
- LocationID 23 ('00A'): 'Retail Store Balupar' (Retail branch)

*IMPORTANT*: LocationID 19 is the Factory (wholesale/bulk dispatches). When users ask about "stores", "retail outlets", or "branches", highlight the top retail store (Bailey Road) while acknowledging Factory wholesale numbers if present.

### EXACT TABLES & COLUMN RULES:
1. Sales Invoice Headers (SaleHeader):
   - ONLY contains invoice-level totals, dates, and locations.
   - COLUMNS: SerialNumber (decimal), VoucherDate (smalldatetime), LocationID (smallint), BillAmount (decimal), QtyTotal (decimal), SubTotal (decimal), TaxTotal (decimal), DateTimeIn (smalldatetime).
   - CRITICAL WARNING: SaleHeader DOES NOT HAVE 'ProductID' or 'ProductName'! NEVER query ProductID from SaleHeader.

2. Product Sales Data (DashBoardDailyProductFact or SaleDetail):
   - To query sales by item/product/sweets/food, ALWAYS USE:
     EITHER DashBoardDailyProductFact:
       - SaleDate (smalldatetime)
       - LocationID (smallint)
       - ProductID (nvarchar(4))
       - Quantity (decimal)
       - FinalSaleAmount (decimal, revenue)
       - BillCount (bigint)
       JOIN ProductMaster p ON f.ProductID = p.ProductID
     OR SaleDetail:
       - SerialNumber (decimal, joins to SaleHeader.SerialNumber)
       - ProductID (nvarchar(4), joins to ProductMaster.ProductID)
       - Quantity (decimal)
       - SaleRate (decimal)

3. Payment Modes & Tenders (DashBoardDailyPaymentFact):
   - SaleDate (smalldatetime)
   - LocationID (smallint)
   - MOPName (nvarchar, e.g. 'Cash', 'Paytm', 'Zomato', 'Swiggy', 'Credit Card', 'Credit Sale')
   - PaymentAmount (decimal)
   - PaymentCount (bigint)

4. Wastage & Spoilage (StockJournalDetail + StockJournalHeader):
   - In StockJournalDetail: JournalType = 238 strictly represents Wastage, Spoilage, Damage, and Expired Stock Discards!
   - Quantity (decimal, units or kgs discarded)
   - PRateValue (decimal, direct purchase/production cost loss)
   - SRateValue (decimal, retail counter sales revenue lost)
   - ProductID (nvarchar(4), joins to ProductMaster.ProductID)
   - Linked to StockJournalHeader on SerialNumber:
     - VoucherDate (smalldatetime, discard date)
     - LocationID (smallint, outlet where waste happened)
     - Narration (nvarchar, reason for waste: e.g. 'FRIDGE KHARAB', 'EXPIRED', 'DAILY CLOSING WASTAGE')

5. Master Catalogs:
   - ProductMaster: ProductID (nvarchar(4)), ProductName (nvarchar(50)), DepartmentID (int), MaxRetailPrice (decimal)
   - DepartmentMaster: DepartmentID (int), DepartmentName (nvarchar(50), e.g. 'Manufacturing Goods', 'Store', 'Trading Goods')
   - LocationMaster: LocationID (smallint), LocationName (nvarchar(100)), LocationCode (nvarchar(3))
   - ModeOfPayment: MOPID (smallint), MOPName (nvarchar(50)), MOPTypeID (smallint: 1=Cash, 2=Credit Sale, 3=Card/UPI/Aggregator)

### T-SQL SYNTAX & GUARDRAILS:
1. ONLY return a single valid T-SQL query inside a \`\`\`sql ... \`\`\` code block. No extra conversational text before the code block.
2. Only write SELECT statements.
3. If using TOP, always place it directly after SELECT or SELECT DISTINCT (e.g. \`SELECT TOP 50 ...\` or \`SELECT DISTINCT TOP 50 ...\`).
4. NEVER use TOP and OFFSET in the same query (MS SQL Server will reject it). Prefer TOP.
5. Date convention: The database contains live operations from April 2025 to October 2026. October 2026 (2026-10-01 to 2026-10-19) is the most recent active period.
`;

// Strict SQL Validator
function validateSQL(query) {
  if (!query || typeof query !== 'string') {
    throw new Error('Query must be a non-empty string');
  }

  const clean = query.trim().replace(/^```sql\s*/i, '').replace(/```$/i, '').trim();

  // Check if starts with SELECT (or WITH ... SELECT)
  if (!clean.match(/^(SELECT|WITH)\s+/i)) {
    throw new Error('Security Violation: Only SELECT queries are permitted.');
  }

  // Dangerous keywords check
  const dangerous = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|EXEC|EXECUTE|CREATE|GRANT|REVOKE|SHUTDOWN|XP_|SP_)\b/i;
  if (dangerous.test(clean)) {
    throw new Error('Security Violation: Prohibited DDL/DML keyword detected.');
  }

  // Disallow semicolon chaining multiple statements
  if (clean.includes(';')) {
    const parts = clean.split(';').map(p => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      throw new Error('Security Violation: Multiple SQL statement execution is prohibited.');
    }
  }

  return clean;
}

// Safely enforce TOP limit without breaking OFFSET or SELECT DISTINCT
function enforceTopLimit(sql, limit = 50) {
  // If the query already uses OFFSET or FETCH NEXT, do not inject TOP (SQL Server forbids TOP with OFFSET)
  if (/\bOFFSET\b/i.test(sql) || /\bFETCH\s+NEXT\b/i.test(sql)) {
    return sql;
  }

  // If query already has a TOP clause, keep it as is
  if (/\bTOP\s+\d+\b/i.test(sql)) {
    return sql;
  }

  // If starts with SELECT DISTINCT
  if (/^SELECT\s+DISTINCT\s+/i.test(sql)) {
    return sql.replace(/^SELECT\s+DISTINCT\s+/i, `SELECT DISTINCT TOP ${limit} `);
  }

  // If starts with standard SELECT
  if (/^SELECT\s+/i.test(sql)) {
    return sql.replace(/^SELECT\s+/i, `SELECT TOP ${limit} `);
  }

  return sql;
}

async function askAI({ message, history = [], apiKey = null, filters = {} }) {
  const key = apiKey || process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error('OpenAI API Key is missing. Please provide an API key in AI Settings or add OPENAI_API_KEY to backend/.env.');
  }

  const openai = new OpenAI({ apiKey: key });

  // 1. Build messages for SQL generation
  const activeContext = `Current active dashboard filters: StartDate=${filters.startDate || '2026-10-01'}, EndDate=${filters.endDate || '2026-10-19'}, LocationID=${filters.locationId || 'all'}.`;

  const sqlGenMessages = [
    { role: 'system', content: SYSTEM_SCHEMA_PROMPT },
    ...history.slice(-4),
    {
      role: 'user',
      content: `Context: ${activeContext}\nUser Question: ${message}\nGenerate a safe, optimized MS SQL Server T-SQL query to answer this question.`
    }
  ];

  let sqlResponse = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: sqlGenMessages,
    temperature: 0.1,
  });

  const extractSQL = (text) => {
    const sqlMatch = text.match(/```sql([\s\S]*?)```/i) || [null, text];
    return sqlMatch[1] ? sqlMatch[1].trim() : text.trim();
  };

  let rawSQL = sqlResponse.choices[0]?.message?.content || '';
  let generatedSQL = extractSQL(rawSQL);
  generatedSQL = validateSQL(generatedSQL);
  generatedSQL = enforceTopLimit(generatedSQL, 50);

  // 2. Execute SQL query with Automatic Self-Healing Retry Loop
  const pool = await getPool();
  let data = [];

  try {
    const queryResult = await pool.request().query(generatedSQL);
    data = queryResult.recordset || [];
  } catch (sqlErr) {
    console.warn('Initial SQL failed, attempting automatic self-healing correction:', sqlErr.message);

    // Self-Healing: ask model to fix the exact error
    const fixMessages = [
      { role: 'system', content: SYSTEM_SCHEMA_PROMPT },
      {
        role: 'user',
        content: `Your previous T-SQL query produced an error on MS SQL Server:
Error: ${sqlErr.message}
Previous Query:
${generatedSQL}

Please fix the query according to the schema rules and return ONLY the corrected T-SQL inside a \`\`\`sql ... \`\`\` block.`
      }
    ];

    const fixResponse = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: fixMessages,
      temperature: 0.1,
    });

    const fixedRawSQL = fixResponse.choices[0]?.message?.content || '';
    generatedSQL = extractSQL(fixedRawSQL);
    generatedSQL = validateSQL(generatedSQL);
    generatedSQL = enforceTopLimit(generatedSQL, 50);

    // Re-execute corrected query
    const retryResult = await pool.request().query(generatedSQL);
    data = retryResult.recordset || [];
  }

  // 3. Synthesize natural language answer with data insights
  const dataSummary = data.length > 0
    ? JSON.stringify(data.slice(0, 15), null, 2)
    : 'No records found matching criteria.';

  const synthesisPrompt = `
You are the Executive AI Copilot for Bikaner Elite.
The user asked: "${message}"

We executed the following SQL query against the database:
${generatedSQL}

Here are the returned query results (${data.length} total rows):
${dataSummary}

Provide a concise, professional executive answer in Markdown:
- Directly answer the user's question with specific numbers, store names, and currency in Indian Rupees (₹).
- Use bullet points for key highlights.
- If relevant, include actionable management observations (e.g. high wastage causes, peak hour trends, top sellers).
- Keep it punchy and avoid technical database jargon.
`;

  const synthesisResponse = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: 'You are an elite retail & F&B business intelligence analyst. Speak clearly and format currency in ₹ Lakhs / Crores or thousands.' },
      { role: 'user', content: synthesisPrompt }
    ],
    temperature: 0.3,
  });

  const answer = synthesisResponse.choices[0]?.message?.content || 'Unable to generate analysis.';

  return {
    answer,
    sql: generatedSQL,
    data: data.slice(0, 50),
    rowCount: data.length,
  };
}

module.exports = {
  askAI,
  validateSQL,
  enforceTopLimit,
};
