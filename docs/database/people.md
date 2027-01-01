# 人物

| 列 | 型 | NULL | 既定値 | 制約 |
| --- | --- | --- | --- | --- |
| id | uuid |  |  | 主キー |
| full_name | text |  |  |  |
| sex | sex（male, female, unknown） |  |  |  |
| life_status | life_status（living, deceased, unknown） |  |  |  |
| birth_year | smallint | 可 |  |  |
| birth_month | smallint | 可 |  |  |
| birth_day | smallint | 可 |  |  |
| death_year | smallint | 可 |  |  |
| death_month | smallint | 可 |  |  |
| death_day | smallint | 可 |  |  |
| created_at | timestamp with time zone |  | now() |  |
| updated_at | timestamp with time zone |  | now() |  |
| status | person_status（active, deleted） |  | 'active'::person_status |  |

## INDEX

なし
