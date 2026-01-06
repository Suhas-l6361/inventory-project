create database inventory;
use inventory;


create table inventory_users(
id int auto_increment primary key,insti_id varchar(20) unique,
name varchar(50),email varchar(50),phone bigint,center_name varchar(100),
city varchar(20), designation varchar(20), address varchar(1000),
role varchar(100),password varchar(50) unique,permissions json,create_at timestamp default current_timestamp);
ALTER TABLE inventory_users ADD COLUMN last_login TIMESTAMP NULL;

select *from inventory_users;

create table vendors(
id int auto_increment primary key,
insti_id varchar(50), name varchar(50), contact_person varchar(60),
email varchar(50), phone bigint, city varchar(30),gst_number varchar(50),
pan_number varchar(50), status varchar(30), bank_name varchar(50), account_holder_name varchar(50),
account_number bigint, ifsc_code varchar(50), account_type varchar(30),
upi_id varchar(50), address varchar(500),create_at timestamp default current_timestamp)AUTO_INCREMENT = 111;

select *from vendors;	

create table product_list(
id int auto_increment primary key,
insti_id varchar(50), product_name varchar(50), compulsory_discription json, 
product_type varchar(30), unites varchar(40),valid_from date, valid_to date,
product_code varchar(30) unique, barcode varchar(100) unique, category varchar(50),
vendor varchar(50), mrp bigint, discount bigint, discount_price bigint, additional_discount bigint,
kg varchar(30), length varchar(30), width varchar(30),
gst varchar(50),selling_price bigint, is_manual bool default false,description varchar(50),added_by varchar(50),
 created_at timestamp default current_timestamp);

select *From product_list;


create table create_purchase(
id int auto_increment primary key, insti_id varchar(50),
vendor varchar(50), order_date date, expected_delivery_date date,
product json,quantity json, price json, total_amount bigint, notes varchar(1000),
created_by varchar(10), created_at timestamp default current_timestamp);

select *from create_purchase;


create table stock_in(
id int auto_increment primary key,insti_id varchar(50), entry_mode varchar(50),
purchase_order varchar(50), receiving_quantity bigint,notes varchar(500),
added_by varchar(50), created_at timestamp default current_timestamp);

select *from stock_in;

create table stock_in_manual(
id int auto_increment primary key,insti_id varchar(50), entry_mode varchar(50),
product json,quantities json, notes varchar(500),
added_by varchar(50), created_at timestamp default current_timestamp);

select *from stock_in_manual;

create table stockout_dispatch(id int auto_increment primary key,
insti_id varchar(50), branch_id varchar(50), branch_name varchar(50),
dispatch_number bigint, product json, quatity json, notes varchar(500), added_by varchar(40),
created_at timestamp default current_timestamp);

select *from stockout_dispatch;



