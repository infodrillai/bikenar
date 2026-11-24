import React from 'react';

export default function TopProductsTable({ products = [] }) {
  if (!products || products.length === 0) {
    return <div className="loading-box"><p>No product performance records</p></div>;
  }

  const formatRevenue = (rev) => {
    return `₹${Math.round(rev).toLocaleString()}`;
  };

  return (
    <div className="table-container">
      <table className="data-table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>Product Name</th>
            <th>Department</th>
            <th className="num-cell">Qty Sold</th>
            <th className="num-cell">Revenue</th>
            <th className="num-cell">Bills</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p, idx) => {
            const isTop3 = idx < 3;
            const badgeClass =
              p.DepartmentName === 'Manufacturing Goods'
                ? 'badge-gold'
                : p.DepartmentName === 'Store'
                ? 'badge-indigo'
                : 'badge-emerald';

            return (
              <tr key={p.ProductID || idx}>
                <td>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      background: isTop3 ? 'rgba(245, 158, 11, 0.2)' : 'var(--bg-input)',
                      color: isTop3 ? 'var(--accent-gold)' : 'var(--text-muted)',
                      border: isTop3 ? '1px solid var(--accent-gold)' : 'none',
                    }}
                  >
                    {idx + 1}
                  </span>
                </td>
                <td style={{ fontWeight: 600 }}>{p.ProductName}</td>
                <td>
                  <span className={`badge ${badgeClass}`}>{p.DepartmentName}</span>
                </td>
                <td className="num-cell">{Math.round(p.totalQty).toLocaleString()}</td>
                <td className="num-cell" style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>
                  {formatRevenue(p.totalRevenue)}
                </td>
                <td className="num-cell">{Number(p.totalBills).toLocaleString()}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
