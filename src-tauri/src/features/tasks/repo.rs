use rusqlite::{params, Connection, OptionalExtension, Row};

use super::model::{ListInput, Task, TaskInput, TaskList};
use crate::core::{time::now_utc_string, validate::new_id};
use crate::error::{invalid, AppError, AppResult};

const TASK_COLS: &str = "id, list_id, title, notes, priority, due_date, due_time, remind_offset_minutes, \
                         checklist_json, completed_at, sort_order, created_at, updated_at";

fn map_list(r: &Row) -> rusqlite::Result<TaskList> {
    Ok(TaskList {
        id: r.get(0)?,
        name: r.get(1)?,
        color: r.get(2)?,
        icon: r.get(3)?,
        sort_order: r.get(4)?,
        created_at: r.get(5)?,
    })
}

fn map_task(r: &Row) -> rusqlite::Result<Task> {
    let checklist_json: String = r.get(8)?;
    Ok(Task {
        id: r.get(0)?,
        list_id: r.get(1)?,
        title: r.get(2)?,
        notes: r.get(3)?,
        priority: r.get(4)?,
        due_date: r.get(5)?,
        due_time: r.get(6)?,
        remind_offset_minutes: r.get(7)?,
        checklist: serde_json::from_str(&checklist_json).unwrap_or_default(),
        completed_at: r.get(9)?,
        sort_order: r.get(10)?,
        created_at: r.get(11)?,
        updated_at: r.get(12)?,
    })
}

// ---------- lists ----------

pub fn lists(conn: &Connection) -> AppResult<Vec<TaskList>> {
    let mut stmt =
        conn.prepare("SELECT id, name, color, icon, sort_order, created_at FROM task_lists ORDER BY sort_order")?;
    let rows = stmt.query_map([], map_list)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn insert_list(conn: &Connection, input: &ListInput) -> AppResult<TaskList> {
    let id = new_id();
    let order: i64 = conn.query_row("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM task_lists", [], |r| r.get(0))?;
    conn.execute(
        "INSERT INTO task_lists (id, name, color, icon, sort_order, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, input.name, input.color, input.icon, order, now_utc_string()],
    )?;
    get_list(conn, &id)
}

pub fn get_list(conn: &Connection, id: &str) -> AppResult<TaskList> {
    conn.query_row(
        "SELECT id, name, color, icon, sort_order, created_at FROM task_lists WHERE id = ?1",
        [id],
        map_list,
    )
    .optional()?
    .ok_or_else(|| AppError::NotFound("list".into()))
}

pub fn update_list(conn: &Connection, id: &str, input: &ListInput) -> AppResult<TaskList> {
    let n = conn.execute(
        "UPDATE task_lists SET name = ?2, color = ?3, icon = ?4 WHERE id = ?1",
        params![id, input.name, input.color, input.icon],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("list".into()));
    }
    get_list(conn, id)
}

pub fn delete_list(conn: &Connection, id: &str) -> AppResult<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM task_lists", [], |r| r.get(0))?;
    if count <= 1 {
        return Err(invalid("you need at least one list"));
    }
    conn.execute("DELETE FROM task_lists WHERE id = ?1", [id])?;
    Ok(())
}

pub fn reorder_lists(conn: &Connection, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute("UPDATE task_lists SET sort_order = ?2 WHERE id = ?1", params![id, i as i64])?;
    }
    Ok(())
}

// ---------- tasks ----------

pub fn tasks(conn: &Connection) -> AppResult<Vec<Task>> {
    let mut stmt = conn.prepare(&format!("SELECT {TASK_COLS} FROM tasks ORDER BY list_id, sort_order"))?;
    let rows = stmt.query_map([], map_task)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Open tasks due on or before `date`, plus tasks completed on `date` (by local date prefix match
/// done by caller). Ordered by due date/time then priority.
pub fn tasks_due_by(conn: &Connection, date: &str) -> AppResult<Vec<Task>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {TASK_COLS} FROM tasks WHERE due_date IS NOT NULL AND due_date <= ?1 \
         ORDER BY due_date, COALESCE(due_time, '99:99'), priority DESC"
    ))?;
    let rows = stmt.query_map([date], map_task)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/// Tasks (open or completed) due between `from` and `to` inclusive (YYYY-MM-DD).
pub fn tasks_due_between(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Task>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {TASK_COLS} FROM tasks WHERE due_date >= ?1 AND due_date <= ?2          ORDER BY due_date, COALESCE(due_time, '99:99'), priority DESC"
    ))?;
    let rows = stmt.query_map([from, to], map_task)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_task(conn: &Connection, id: &str) -> AppResult<Task> {
    conn.query_row(&format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"), [id], map_task)
        .optional()?
        .ok_or_else(|| AppError::NotFound("task".into()))
}

pub fn insert_task(conn: &Connection, input: &TaskInput) -> AppResult<Task> {
    get_list(conn, &input.list_id)?;
    let id = new_id();
    let now = now_utc_string();
    // New tasks go to the top of their list.
    let order: i64 = conn.query_row(
        "SELECT COALESCE(MIN(sort_order), 1) - 1 FROM tasks WHERE list_id = ?1",
        [&input.list_id],
        |r| r.get(0),
    )?;
    conn.execute(
        &format!("INSERT INTO tasks ({TASK_COLS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?11)"),
        params![
            id,
            input.list_id,
            input.title,
            input.notes,
            input.priority,
            input.due_date,
            input.due_time,
            input.remind_offset_minutes,
            serde_json::to_string(&input.checklist)?,
            order,
            now
        ],
    )?;
    get_task(conn, &id)
}

pub fn update_task(conn: &Connection, id: &str, input: &TaskInput) -> AppResult<Task> {
    get_list(conn, &input.list_id)?;
    let n = conn.execute(
        "UPDATE tasks SET list_id = ?2, title = ?3, notes = ?4, priority = ?5, due_date = ?6, due_time = ?7, \
         remind_offset_minutes = ?8, checklist_json = ?9, updated_at = ?10 WHERE id = ?1",
        params![
            id,
            input.list_id,
            input.title,
            input.notes,
            input.priority,
            input.due_date,
            input.due_time,
            input.remind_offset_minutes,
            serde_json::to_string(&input.checklist)?,
            now_utc_string()
        ],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("task".into()));
    }
    get_task(conn, id)
}

pub fn set_completed(conn: &Connection, id: &str, completed: bool) -> AppResult<Task> {
    let now = now_utc_string();
    let value = completed.then(|| now.clone());
    let n = conn.execute(
        "UPDATE tasks SET completed_at = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, value, now],
    )?;
    if n == 0 {
        return Err(AppError::NotFound("task".into()));
    }
    get_task(conn, id)
}

pub fn delete_task(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    Ok(())
}

pub fn reorder_tasks(conn: &Connection, list_id: &str, ids: &[String]) -> AppResult<()> {
    for (i, id) in ids.iter().enumerate() {
        conn.execute(
            "UPDATE tasks SET sort_order = ?3 WHERE id = ?1 AND list_id = ?2",
            params![id, list_id, i as i64],
        )?;
    }
    Ok(())
}

pub fn seed_default_lists(conn: &Connection) -> AppResult<Vec<TaskList>> {
    let defaults = [
        ("Personal", "#f2a65a", "user"),
        ("Work", "#7aa2f7", "briefcase"),
        ("University", "#9ece6a", "graduation-cap"),
    ];
    let mut out = Vec::new();
    for (name, color, icon) in defaults {
        out.push(insert_list(
            conn,
            &ListInput { name: name.into(), color: color.into(), icon: icon.into() },
        )?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;

    fn input(list_id: &str, title: &str) -> TaskInput {
        TaskInput {
            list_id: list_id.into(),
            title: title.into(),
            notes: String::new(),
            priority: 2,
            due_date: Some("2026-12-01".into()),
            due_time: Some("09:30".into()),
            remind_offset_minutes: Some(5),
            checklist: vec![],
        }
    }

    #[test]
    fn crud_and_reorder() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let lists = seed_default_lists(c)?;
            let list = &lists[0].id;
            let a = insert_task(c, &input(list, "A"))?;
            let b = insert_task(c, &input(list, "B"))?;
            // newest first
            let all = tasks(c)?;
            assert_eq!(all[0].id, b.id);

            reorder_tasks(c, list, &[a.id.clone(), b.id.clone()])?;
            let all = tasks(c)?;
            assert_eq!(all[0].id, a.id);

            let done = set_completed(c, &a.id, true)?;
            assert!(done.completed_at.is_some());
            let undone = set_completed(c, &a.id, false)?;
            assert!(undone.completed_at.is_none());

            let mut edit = input(list, "A2");
            edit.priority = 3;
            let updated = update_task(c, &a.id, &edit)?;
            assert_eq!(updated.title, "A2");
            assert_eq!(updated.priority, 3);

            delete_task(c, &b.id)?;
            assert_eq!(tasks(c)?.len(), 1);
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn cannot_delete_last_list() {
        let db = Db::open_in_memory().unwrap();
        db.with(|c| {
            let l = insert_list(c, &ListInput { name: "Only".into(), color: "#fff".into(), icon: "list".into() })?;
            assert!(delete_list(c, &l.id).is_err());
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn validation_rejects_time_without_date() {
        let mut i = input("00000000-0000-0000-0000-000000000000", "x");
        i.due_date = None;
        assert!(i.validated().is_err());
    }
}
