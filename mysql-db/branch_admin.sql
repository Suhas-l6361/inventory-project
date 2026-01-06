use inventory;

create table branch_admin_orders(
id int auto_increment primary key,insti_id varchar(50),products json,quantity json, price json,
total_amount bigint, delivery_address varchar(1000), payment_method varchar(50),
notes varchar(1000), reginal_director_approve bool default false,super_admin_approve bool default false,
 reginal_director_rejected bool default false,super_admin_rejected bool default false,
added_by varchar(50), approved_by json, created_at timestamp default current_timestamp);


select *from branch_admin_orders;

create table branch_admin_bill(
id int auto_increment primary key, insti_id varchar(50), name varchar(50),phone bigint,
email varchar(100),address varchar(1000), student_id varchar(50),school_name varchar(50),product_code varchar(100),
class varchar(50),section varchar(50),bill_discount bigint,total_amount bigint, paid_amount bigint,
payment_method varchar(50),amount_pad bigint,notes varchar(100),added_by varchar(50),
created_at timestamp default current_timestamp);

select *from branch_admin_bill;

create table uniform_set_bulk(
id int auto_increment primary key, insti_id varchar(50), setName varchar(50),
description varchar(500),schoolName varchar(50),item_id json, item_name json,
size varchar(225), color varchar(30), quantity bigint, totalAmount bigint, added_by varchar(50),
created_at timestamp default current_timestamp);

select *from uniform_set_bulk;



create table book_set_bulk(
id int auto_increment primary key, insti_id varchar(50), bookSetName varchar(50),
class varchar(50), academicYear varchar(50), schoolName varchar(50),description varchar(100),
item_id json, item_name json,subject varchar(50), quantity bigint,totalAmount bigint,
added_by varchar(50),created_at timestamp default current_timestamp);

select *from book_set_bulk;


create table preBooking(
id int auto_increment primary key, insti_id varchar(50), Name varchar(50), phone bigint,
student_id varchar(50), schoolName varchar(100), class varchar(20),section varchar(20),
item_id json, item_name json, advance_paid bigint, delivery_expected date,notes varchar(1000),
added_by varchar(50),created_at timestamp default current_timestamp);

select *from preBooking;

use inventory;


create table bulkOrder(
id int auto_increment primary key, insti_id varchar(50), schoolName varchar(100),
Name varchar(50), phone bigint,address varchar(500),item_id json, item_name json,total bigint,
payment varchar(50),notes varchar(500),added_by varchar(50),created_at timestamp default current_timestamp);

select *from bulkOrder;