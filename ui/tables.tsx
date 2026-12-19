import React, { useState } from "react";
import { useSession, t, locale } from "./core";
import { DataView } from "./workspace";
export function Table({
  head,
  rows,
  actions,
  tools = false,
}: {
  head: string[];
  rows: React.ReactNode[][];
  tools?: boolean;
  actions?: (rows:string[][],scope:string)=>React.ReactNode;
}) {
  const { me, tab } = useSession();
  const [order, sort] = useState({ i: -1, dir: 1 }),
    [filter, set] = useState("");
  if (!rows.length)
    return <p className="empty">{t("No records for this selection.")}</p>;
  // Use the same text for display, search and sorting. Never translate free-text cells.
  const displayed = rows.map((row) =>
    row.map((x, k) =>
      typeof x === "string" &&
      (["Activity", "Role", "Status", "State", "Decision"].includes(head[k]) ||
        (head[k] === "Needed" && x === "Unreachable"))
        ? t(x)
        : x,
    ),
  );
  const interactive = rows.some((row) =>
    row.some((cell) => React.isValidElement(cell)),
  );
  if (!interactive && (rows.length >= 4 || tools))
    return (
      <div className="dataView">
        <DataView
          actions={actions}
          key={head.join()}
          storage={["edtCols", me.id, tab, ...head].join(":")}
          head={head}
          rows={displayed.map((row) => row.map((x) => String(x ?? "")))}
        />
      </div>
    );
  const list = displayed.filter(
    (row) =>
      row.some(
        (s) =>
          typeof s === "string" &&
          s.toLowerCase().includes(filter.toLowerCase()),
      ) || !filter,
  );
  if (order.i >= 0)
    list.sort(
      (a, b) =>
        String(a[order.i]).localeCompare(String(b[order.i]), locale(), {
          numeric: true,
        }) * order.dir,
    );
  return (
    <>
      {rows.length > 5 && (
        <input
          className="rowSearch"
          type="search"
          placeholder={t("Filter rows")}
          aria-label={t("Filter rows")}
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
      )}
      <div className="scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th
                  key={i}
                  scope="col"
                  aria-sort={
                    order.i === i
                      ? order.dir > 0
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {rows.length > 1 &&
                  !rows.some((r) => React.isValidElement(r[i])) ? (
                    <button
                      className="sortCell"
                      onClick={() =>
                        sort({ i, dir: order.i === i ? -order.dir : 1 })
                      }
                    >
                      {t(h)}
                    </button>
                  ) : (
                    t(h)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i}>
                {r.map((x, k) => (
                  <td key={k}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
